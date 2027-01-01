import { HoverCardError, type HoverCardBackend } from "../types"
import {
  detectLanguageCandidates,
  isDetected,
  toTranslatorLanguage,
  type DetectedLanguage,
} from "../language"
import { translatorSetupNeeded } from "../translatorSetup"
import { logHoverCard } from "../log"
import {
  TRANSLATE_MAX_LENGTH,
  type TranslateInput,
  type TranslateOutput,
} from "../providers/translateTypes"
import {
  ANY_MARK,
  fromMarkup,
  toMarkup,
  uniformStyle,
  type Notation,
} from "../inlineMarkup"
import { blocksFromText, spansText, type TextBlock } from "../textBlocks"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"

// Translator instances are reused per language pair; creating one is costly.
// Only the recently used pairs are kept, since each holds a loaded model.
const MAX_TRANSLATORS = 3
type TranslatorEntry = {
  promise: Promise<AITranslator>
  /**
   * Progress listeners while the creation is in progress (null after): a
   * load that waits for a creation started by an earlier (e.g. cancelled)
   * load shows the download progress too.
   */
  listeners: Set<(fraction: number) => void> | null
}
const translators = new Map<string, TranslatorEntry>()

/** The pair and the cache entry of each translator created here. */
const entries = new WeakMap<
  AITranslator,
  { key: string; entry: TranslatorEntry }
>()

const release = ({ promise }: TranslatorEntry) => {
  promise.then(
    (t) => t.destroy(),
    () => {},
  )
}

/** Release every translator, e.g. when the page goes away. */
function releaseTranslators() {
  for (const entry of translators.values()) release(entry)
  translators.clear()
}

if (typeof window !== "undefined") {
  // A page restored from the back/forward cache creates them again on use.
  window.addEventListener("pagehide", releaseTranslators)
}

const isNotAllowed = (e: unknown): boolean =>
  e instanceof DOMException && e.name === "NotAllowedError"

// Fail when the download makes no progress, instead of loading forever.
const CREATE_STALL_TIMEOUT_MS = 15_000
// A model already downloaded reports no progress while it is loaded, which
// takes long on some browsers: seen over 15 seconds on Opera for Windows.
const CREATE_LOAD_TIMEOUT_MS = 120_000

/**
 * @param downloaded - Whether the model is downloaded ("available"): no
 *   progress is reported then, and it is given longer to load.
 */
async function getTranslator(
  sourceLanguage: string,
  targetLanguage: string,
  onProgress?: (fraction: number) => void,
  downloaded = false,
): Promise<AITranslator> {
  const key = `${sourceLanguage}>${targetLanguage}`
  const cached = translators.get(key)
  if (cached) {
    // Move to the end: the most recently used.
    translators.delete(key)
    translators.set(key, cached)
    if (onProgress) cached.listeners?.add(onProgress)
    return cached.promise
  }

  const listeners = new Set(onProgress ? [onProgress] : [])
  const promise = new Promise<AITranslator>((resolve, reject) => {
    // Abort create() on a stall too, so that the browser does not keep a
    // pending creation (and its download) that later ones may wait behind.
    const controller = new AbortController()
    const started = performance.now()
    let timer = 0
    const armTimer = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(
        () => {
          reject(
            new HoverCardError(
              "failed",
              downloaded ? "Model load timed out" : "Model download stalled",
            ),
          )
          controller.abort()
        },
        downloaded ? CREATE_LOAD_TIMEOUT_MS : CREATE_STALL_TIMEOUT_MS,
      )
    }
    armTimer()
    Translator!
      .create({
        sourceLanguage,
        targetLanguage,
        signal: controller.signal,
        monitor(m) {
          m.addEventListener("downloadprogress", (e) => {
            logHoverCard("download progress", key, e.loaded)
            armTimer()
            listeners.forEach((listener) => listener(e.loaded))
          })
        },
      })
      .then((translator) => {
        // Created after the stall gave up on it, ignoring the abort:
        // nothing uses it, so release it.
        if (controller.signal.aborted) {
          translator.destroy()
          return
        }
        logHoverCard(
          "translator created in",
          Math.round(performance.now() - started),
          "ms:",
          key,
        )
        entries.set(translator, { key, entry })
        resolve(translator)
      }, reject)
      .finally(() => {
        window.clearTimeout(timer)
        // Settled after the entry is made: create() is asynchronous.
        entry.listeners = null
      })
  })
  const entry: TranslatorEntry = { promise, listeners }
  translators.set(key, entry)
  // Drop failed attempts so that a later click (user activation) can retry.
  promise.catch(() => {
    if (translators.get(key) === entry) translators.delete(key)
  })
  // Release the least recently used pairs beyond the limit.
  while (translators.size > MAX_TRANSLATORS) {
    const [oldestKey, oldest] = translators.entries().next().value!
    translators.delete(oldestKey)
    release(oldest)
  }
  return promise
}

// A dash between clauses: an em dash, a spaced en dash or hyphen, or "--".
// Not one in a range ("10–20"), a formula ("5 - 3"), a compound word, a
// command option ("push --force") or at the start of the text.
// The marks of inline styles may be next to it ("**trivial**—but").
const CLAUSE_DASH = new RegExp(
  String.raw`(?<=[\p{L}\p{N}\p{Pe}\p{Pf}"'%](?:${ANY_MARK})*)` +
    String.raw`(?:\s*—\s*|\s+(?:–|-{1,3})\s+|-{2,3})` +
    String.raw`(?=(?:${ANY_MARK})*[\p{L}\p{Ps}\p{Pi}"'])`,
  "gu",
)

/**
 * Replace the dashes between clauses with commas. The English model of the
 * Translator API may drop everything after such a dash; it translates the
 * whole sentence with a comma.
 */
const replaceClauseDashes = (text: string) => text.replace(CLAUSE_DASH, ", ")

/** A load that holds a translator: its calls in progress, and more. */
type Holder = { holds: number; calls: number; onAbort: () => void }

/**
 * The loads that hold each translator, by their signal: from when they get
 * it until they end, whether or not a call is in progress.
 */
const holders = new WeakMap<AITranslator, Map<AbortSignal, Holder>>()

/**
 * Discard a slow translator when a load is cancelled while its calls are in
 * progress, so that the next load creates a new one. A slow one (seen on
 * Opera) keeps translating a call whose signal is aborted, and later calls
 * wait behind it; destroy() stops them. Creating it again takes about a
 * millisecond once the model is loaded. A fast one stops on the signal, and
 * is kept, as is a translator that another load holds, even before it calls
 * it.
 */
function discardIfAbandoned(translator: AITranslator, signal: AbortSignal) {
  const held = holders.get(translator)
  if (!held?.get(signal)?.calls) return
  held.delete(signal)
  if ([...held.keys()].some((other) => !other.aborted)) return
  const owner = entries.get(translator)
  if (!owner || slowPairs.get(owner.key) !== true) return
  if (translators.get(owner.key) === owner.entry) {
    translators.delete(owner.key)
  }
  logHoverCard("translator discarded after a cancel:", owner.key)
  translator.destroy()
}

/** Hold the translator for the load of the signal; returns the release. */
function holdTranslator(translator: AITranslator, signal: AbortSignal) {
  let held = holders.get(translator)
  if (!held) {
    held = new Map()
    holders.set(translator, held)
  }
  let holder = held.get(signal)
  if (!holder) {
    const onAbort = () => discardIfAbandoned(translator, signal)
    holder = { holds: 0, calls: 0, onAbort }
    held.set(signal, holder)
    signal.addEventListener("abort", onAbort, { once: true })
  }
  const current = holder
  current.holds++
  return () => {
    if (--current.holds > 0 || held.get(signal) !== current) return
    held.delete(signal)
    signal.removeEventListener("abort", current.onAbort)
  }
}

/** Count a call in progress for the load of the signal, which holds it. */
function trackCall(translator: AITranslator, signal: AbortSignal) {
  const holder = holders.get(translator)?.get(signal)
  if (holder) holder.calls++
  return () => {
    if (holder) holder.calls--
  }
}

/**
 * Get the translator of the pair and hold it for the load while fn uses it.
 * fn calls it with the signal it is given, which is also aborted when fn
 * fails: the calls still in progress are then cancelled as on a cancel of
 * the load, so that they do not keep a slow translator busy.
 */
async function withTranslator<T>(
  sourceLanguage: string,
  targetLanguage: string,
  opts: {
    signal: AbortSignal
    onProgress?: (fraction: number) => void
    availability: AIAvailability
  },
  fn: (translator: AITranslator, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const translator = await createTranslator(
    sourceLanguage,
    targetLanguage,
    opts.onProgress,
    opts.availability === "available",
  )
  const failed = new AbortController()
  const signal = AbortSignal.any([opts.signal, failed.signal])
  const release = holdTranslator(translator, signal)
  try {
    return await fn(translator, signal)
  } catch (e) {
    failed.abort(e)
    throw e
  } finally {
    release()
  }
}

/**
 * Translate one text with one call of the API, logging exactly what is given
 * to it and what it returns. JSON makes the line breaks visible.
 */
async function translateUnit(
  translator: AITranslator,
  original: string,
  sourceLanguage: string,
  signal: AbortSignal,
  label: string,
): Promise<string> {
  // Only English is known to need it; other languages keep their dashes.
  const text =
    sourceLanguage === "en" ? replaceClauseDashes(original) : original
  logHoverCard(`translate() ${label} in:`, text.length, JSON.stringify(text))
  signal.throwIfAborted()
  const done = trackCall(translator, signal)
  let translated: string
  try {
    translated = await translator.translate(text, { signal })
  } finally {
    done()
  }
  logHoverCard(
    `translate() ${label} out:`,
    translated.length,
    JSON.stringify(translated),
  )
  return translated
}

/**
 * Translate texts into the target language, downloading the model when
 * needed, as the translate provider does.
 * Returns null when the pair cannot be translated (no Translator API, same
 * language, unsupported pair), so that the caller keeps the original texts.
 * Throws HoverCardError("needsActivation") when the download needs a user
 * gesture: the card then asks for a click, which retries with one.
 */
export async function translateTexts(
  texts: string[],
  sourceLanguage: string,
  targetLanguage: string,
  opts: { signal: AbortSignal; onProgress?: (fraction: number) => void },
): Promise<string[] | null> {
  const { signal, onProgress } = opts
  if (typeof Translator === "undefined") return null
  if (sourceLanguage === targetLanguage) return null

  const availability = await Translator.availability({
    sourceLanguage,
    targetLanguage,
  }).catch((e) => {
    throw toCreateError(e, sourceLanguage, targetLanguage)
  })
  logHoverCard("availability:", `${sourceLanguage}>${targetLanguage}`, {
    availability,
  })
  if (availability === "unavailable") return null
  return withTranslator(
    sourceLanguage,
    targetLanguage,
    { signal, onProgress, availability },
    (translator, signal) =>
      Promise.all(
        texts.map((text, i) =>
          translateUnit(
            translator,
            text,
            sourceLanguage,
            signal,
            `text ${i + 1}/${texts.length}`,
          ),
        ),
      ),
  )
}

/**
 * An error of the Translator API as HoverCardError: "needsActivation" when
 * the download needs a user gesture, with the pair to download, "failed"
 * otherwise.
 */
function toCreateError(
  e: unknown,
  sourceLanguage: string,
  targetLanguage: string,
): HoverCardError {
  logHoverCard("create() failed:", e)
  if (e instanceof HoverCardError) return e
  if (isNotAllowed(e)) {
    return new HoverCardError("needsActivation", String(e), {
      cause: e,
      sourceLanguage,
      targetLanguage,
    })
  }
  return new HoverCardError("failed", String(e), { cause: e })
}

const createTranslator = (
  sourceLanguage: string,
  targetLanguage: string,
  onProgress?: (fraction: number) => void,
  downloaded?: boolean,
): Promise<AITranslator> =>
  getTranslator(sourceLanguage, targetLanguage, onProgress, downloaded).catch(
    (e) => {
      throw toCreateError(e, sourceLanguage, targetLanguage)
    },
  )

// Words in the text; a name or a short phrase often stays the same.
const WORD = /\p{L}+/gu
const MIN_WORDS_TO_CHECK = 3

// The dashes too: the text given to the API may have commas instead.
const normalize = (text: string) =>
  replaceClauseDashes(text).trim().replace(/\s+/g, " ").toLowerCase()

/**
 * Whether a translation returned the text as it is, which happens when the
 * text is not in the source language. Short text is not judged: a name or
 * a term often stays the same in the other language.
 */
function isUntranslated(original: string, translated: string): boolean {
  // Compare first: a translation almost always differs.
  if (normalize(original) !== normalize(translated)) return false
  return (original.match(WORD)?.length ?? 0) >= MIN_WORDS_TO_CHECK
}

const joinBlocks = (blocks: TextBlock[]) => blocks.map((b) => b.text).join("\n")

/**
 * A translator slower than this, in milliseconds per character, is slow.
 * Measured on a MacBook: Opera's takes about 10, Chrome's well under 1.
 * Opera also translates one text at a time, so each retry of the inline
 * styles makes every block wait longer.
 */
const SLOW_MS_PER_CHAR = 3
// A batch is judged once it took this long, or translated this many
// characters: short texts have a fixed cost.
const SLOW_MIN_MS = 300
const SLOW_MIN_CHARS = 200
// The fixed cost of a call, in milliseconds, not counted against its
// characters: many short texts, e.g. a list, would make a fast translator
// look slow.
const SLOW_CALL_MS = 50

/**
 * Whether the translator of each language pair was slow in the latest batch
 * of blocks, e.g. "en>ja". The next batch starts from it.
 */
const slowPairs = new Map<string, boolean>()

/**
 * The judgements are kept in the storage too: the hover card window is a new
 * page each time it opens, and would otherwise start unjudged every time.
 */
let slowPairsLoaded: Promise<void> | null = null
function loadSlowPairs(): Promise<void> {
  slowPairsLoaded ??= Storage.get<Record<string, boolean> | undefined>(
    LOCAL_STORAGE_KEY.SLOW_TRANSLATORS,
  )
    .then((stored) => {
      for (const [pair, slow] of Object.entries(stored ?? {})) {
        // A judgement made on this page meanwhile is newer.
        if (!slowPairs.has(pair)) slowPairs.set(pair, slow)
      }
    })
    .catch((e) => {
      logHoverCard("failed to load the translator speed:", e)
      // Read again by the next batch.
      slowPairsLoaded = null
    })
  return slowPairsLoaded
}

/**
 * Saves the judgement of the pair, keeping those another page saved. Two
 * pages that save at the same moment may lose one of them: it is measured
 * again then.
 */
function saveSlowPair(pair: string, slow: boolean) {
  Storage.update<Record<string, boolean> | undefined>(
    LOCAL_STORAGE_KEY.SLOW_TRANSLATORS,
    (stored) => ({ ...stored, [pair]: slow }),
  ).catch((e) => logHoverCard("failed to save the translator speed:", e))
}

/**
 * Measures the speed of the translator over a batch of blocks: the time
 * since its first text returned, divided by the characters returned since.
 * It is the throughput, whether the browser translates the texts one at a
 * time or in parallel, so a queued call is not taken for a slow one.
 */
function createSpeedMeter(pair: string) {
  // Measured from the first text returned: the first call has a fixed cost,
  // e.g. of a translator just created, which a short text would take for a
  // slow translator.
  let started: number | null = null
  let chars = 0
  let calls = 0
  return {
    /** Records a text that the translator has returned. */
    record(length: number) {
      if (started == null) {
        started = performance.now()
        return
      }
      chars += length
      calls++
      const elapsed = performance.now() - started
      // Too little to judge: keep what the last batch found.
      if (elapsed < SLOW_MIN_MS && chars < SLOW_MIN_CHARS) return
      const translating = Math.max(elapsed - calls * SLOW_CALL_MS, 0)
      const slow = translating / Math.max(chars, 1) >= SLOW_MS_PER_CHAR
      if (slow === slowPairs.get(pair)) return
      logHoverCard("translator speed:", pair, {
        elapsed: Math.round(elapsed),
        chars,
        slow,
      })
      slowPairs.set(pair, slow)
      saveSlowPair(pair, slow)
    },
  }
}

/**
 * The notations of inline styles, the best one first. Measured on Chrome:
 * - From English, Markdown reads better: a tag may repeat the word in it
 *   ("最高の <b>Best</b> の本"), which cannot be detected.
 * - From Japanese, the opening Markdown mark is often dropped, and tags are
 *   kept. Other languages are assumed to be the same.
 */
const notationsFor = (sourceLanguage: string): Notation[] =>
  sourceLanguage === "en" ? ["markdown", "tags"] : ["tags", "markdown"]

/**
 * Translate the text of a block, keeping its inline styles. When the
 * translation does not keep their marks, the other notation is tried, then
 * without the links, then with the code only, and then without any.
 * On a slow translator, the links are not kept: their marks are the most
 * often lost, and each retry makes every block wait.
 */
async function translateInline(
  { text, spans }: TextBlock,
  sourceLanguage: string,
  translate: (text: string) => Promise<string>,
  isSlow: () => boolean,
): Promise<Pick<TextBlock, "text" | "spans">> {
  if (spans == null) return { text: await translate(text) }
  const uniform = uniformStyle(spans)
  // Code is not translated.
  if (uniform?.code) return { text, spans }
  if (uniform != null) {
    const translated = await translate(text)
    return { text: translated, spans: [{ text: translated, ...uniform }] }
  }
  const notations = notationsFor(sourceLanguage)
  // Many links make it likely that a mark is lost: keep the emphasis then.
  const noLinks = spans.map(({ link: _, ...span }) => span)
  const hasEmphasis = spans.some((s) => s.bold || s.italic || s.strike)
  // The code alone: its placeholders are kept more often than the marks.
  const codeOnly = spans.map(({ text, code }) => ({ text, code }))
  const markups = [
    ...notations.map((n) => toMarkup(spans, n)),
    hasEmphasis ? toMarkup(noLinks, notations[0]) : null,
    spans.some((s) => s.code) ? toMarkup(codeOnly, "tags") : null,
  ]
  const tried = new Set<string>()
  for (const markup of markups) {
    if (markup == null || tried.has(markup.text)) continue
    // Checked at each attempt: the speed is known once a text is returned.
    if (markup.hasLinks && isSlow()) continue
    tried.add(markup.text)
    const translated = fromMarkup(await translate(markup.text), markup)
    if (translated != null) {
      return {
        text: spansText(translated),
        spans: translated,
      }
    }
    logHoverCard("inline styles not kept:", JSON.stringify(markup.text))
  }
  return { text: await translate(text) }
}

/**
 * The blocks to translate. Code in a text is kept as it is, but when only
 * code is selected, it is translated as text: the user asks for it.
 */
function translatableBlocks(blocks: TextBlock[]): TextBlock[] {
  const isCode = blocks.every((b) => b.spans?.every((s) => s.code))
  return isCode ? blocks.map((b) => ({ ...b, spans: undefined })) : blocks
}

/**
 * Translate each block on its own, keeping its kind and marker: given the
 * whole text, the Translator API joins its lines into one sentence.
 * Until the speed of the translator is known, the blocks are translated one
 * at a time: the blocks given before it is known would be translated with
 * the links even on a slow translator. Then the rest are given at once.
 * On a slow translator, each time the blocks from the first one are
 * translated further, they are reported with onPartial, to be shown while
 * the rest is translated: it takes a second or more for each block.
 */
async function translateBlocks(
  translator: AITranslator,
  blocks: TextBlock[],
  sourceLanguage: string,
  targetLanguage: string,
  signal: AbortSignal,
  onPartial?: (blocks: TextBlock[]) => void,
): Promise<TextBlock[]> {
  const pair = `${sourceLanguage}>${targetLanguage}`
  await loadSlowPairs()
  const speed = createSpeedMeter(pair)
  // Read at each use: the speed is known once a text is returned.
  const isSlow = () => slowPairs.get(pair) === true
  const translateBlock = async (
    block: TextBlock,
    i: number,
  ): Promise<TextBlock> => ({
    ...block,
    // Not those of the source, when the translation has none.
    spans: undefined,
    ...(await translateInline(
      block,
      sourceLanguage,
      async (text) => {
        const translated = await translateUnit(
          translator,
          text,
          sourceLanguage,
          signal,
          `${block.kind} ${i + 1}/${blocks.length}`,
        )
        speed.record(text.length)
        return translated
      },
      isSlow,
    )),
  })

  const translated: (TextBlock | undefined)[] = []
  // The number of blocks translated from the first one, as last reported.
  let reported = 0
  const done = (block: TextBlock, i: number) => {
    translated[i] = block
    let leading = reported
    while (translated[leading] != null) leading++
    // The last block is not partial: run returns all of them.
    if (leading === reported || leading === blocks.length) return
    reported = leading
    // Only on a slow translator: a fast one would flash each part.
    if (signal.aborted || !isSlow()) return
    onPartial?.(translated.slice(0, leading) as TextBlock[])
  }
  let start = 0
  while (start < blocks.length && !slowPairs.has(pair)) {
    done(await translateBlock(blocks[start], start), start)
    start++
  }
  await Promise.all(
    blocks
      .slice(start)
      .map(async (block, j) =>
        done(await translateBlock(block, start + j), start + j),
      ),
  )
  return translated as TextBlock[]
}

/**
 * On-device translation with Chrome's built-in Translator API.
 * Runs in the content script; the text never leaves the device.
 */
export const chromeTranslatorBackend: HoverCardBackend<
  TranslateInput,
  TranslateOutput
> = {
  id: "chromeTranslator",

  async isAvailable(ctx) {
    const available = typeof Translator !== "undefined"
    logHoverCard("Translator API exposed:", available, {
      languageDetector: typeof LanguageDetector !== "undefined",
    })
    // On Opera, the API cannot translate until it is set up in the
    // settings: the translation site is shown with how to set it up.
    // Every language would be "unavailable" otherwise, and the text taken
    // as already in the user's language.
    return (
      available && (await translatorSetupNeeded(ctx.targetLanguage)) == null
    )
  },

  async run(input, { signal, ctx, onPartial }) {
    // Read while the language is detected and the translator created.
    void loadSlowPairs()
    if (input.text.length > TRANSLATE_MAX_LENGTH) {
      throw new HoverCardError("tooLong", `Longer than ${TRANSLATE_MAX_LENGTH}`)
    }
    const candidates = await detectLanguageCandidates(
      input.text,
      signal,
      ctx.pageLang,
    )
    const targetLanguage = toTranslatorLanguage(ctx.targetLanguage)

    // Use the most likely source language that can be translated.
    // A guess may be wrong, so an unsupported pair moves on to the next
    // candidate instead of failing, and so does a translation that returns
    // the text as it is (the text was not in that language). A language
    // detected from the text is not replaced by a guess: translating
    // Icelandic as English would return the text as it is.
    // Each block is translated on its own; each line without the structure.
    const sourceBlocks = translatableBlocks(
      input.blocks ?? blocksFromText(input.text),
    )
    let unchanged: string | null = null
    // A guess of the user's language, e.g. from the page's language, which
    // a short foreign phrase on the page is not in.
    let guessedTarget: DetectedLanguage | null = null
    for (const candidate of candidates) {
      signal.throwIfAborted()
      const source = toTranslatorLanguage(candidate.language)
      if (source === targetLanguage) {
        if (!isDetected(candidate)) {
          guessedTarget ??= candidate
          continue
        }
        // A wrong guess for text that did not translate is not a reason to
        // say that it is already in the user's language.
        if (unchanged != null) continue
        throw new HoverCardError(
          "notApplicable",
          `Already in user's language (${candidate.source})`,
        )
      }
      // A malformed tag, e.g. from the page's lang attribute, rejects with
      // a RangeError: it cannot be translated, as an unsupported pair.
      const availability = await Translator!
        .availability({
          sourceLanguage: source,
          targetLanguage,
        })
        .catch((e): AIAvailability => {
          logHoverCard("availability() failed:", source, e)
          return "unavailable"
        })
      logHoverCard("availability:", `${source}>${targetLanguage}`, {
        availability,
        source: candidate.source,
        userActivation: JSON.stringify({
          isActive: navigator.userActivation?.isActive,
          hasBeenActive: navigator.userActivation?.hasBeenActive,
        }),
      })
      if (availability === "unavailable") {
        if (isDetected(candidate)) {
          throw new HoverCardError(
            "unsupported",
            `Detected ${source} is not supported to ${targetLanguage}`,
            { sourceLanguage: source },
          )
        }
        continue
      }

      const started = performance.now()
      const blocks = await withTranslator(
        source,
        targetLanguage,
        { signal, onProgress: ctx.onProgress, availability },
        (translator, signal) =>
          translateBlocks(
            translator,
            sourceBlocks,
            source,
            targetLanguage,
            signal,
            onPartial &&
              ((partial) => {
                // Only a text that changed: the source language may be
                // wrong, and the next candidate is tried then. A short text
                // as it is cannot be told from a name kept as it is.
                const text = joinBlocks(partial)
                const sourceText = joinBlocks(
                  sourceBlocks.slice(0, partial.length),
                )
                if (normalize(sourceText) === normalize(text)) return
                onPartial({
                  text,
                  blocks: partial,
                  sourceLanguage: source,
                  targetLanguage,
                })
              }),
          ),
      )
      const text = joinBlocks(blocks)
      logHoverCard(
        "translated in",
        Math.round(performance.now() - started),
        "ms:",
        blocks.length,
        "blocks:",
        text.slice(0, 60),
      )
      if (!isUntranslated(joinBlocks(sourceBlocks), text)) {
        return { text, blocks, sourceLanguage: source, targetLanguage }
      }
      unchanged = source
    }
    // No other language translated it: it is likely in the user's language.
    if (guessedTarget != null) {
      throw new HoverCardError(
        "notApplicable",
        `Already in user's language (${guessedTarget.source})`,
      )
    }
    if (unchanged != null) {
      throw new HoverCardError(
        "unsupported",
        `Returned as it is from ${unchanged} to ${targetLanguage}`,
        { sourceLanguage: unchanged },
      )
    }
    throw new HoverCardError(
      "unsupported",
      candidates.length === 0
        ? "Source language not detected"
        : `No supported pair to ${targetLanguage}`,
    )
  },
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  MAX_TRANSLATORS,
  CREATE_STALL_TIMEOUT_MS,
  CREATE_LOAD_TIMEOUT_MS,
  SLOW_MS_PER_CHAR,
  SLOW_MIN_MS,
  slowPairs,
  resetSlowPairsLoaded: () => {
    slowPairsLoaded = null
  },
  releaseTranslators,
  getTranslator,
  replaceClauseDashes,
}
