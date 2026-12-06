import { HoverCardError, type HoverCardBackend } from "../types"
import {
  detectLanguageCandidates,
  isDetected,
  toTranslatorLanguage,
} from "../language"
import { logHoverCard } from "../log"
import type {
  TranslateInput,
  TranslateOutput,
} from "../providers/translateTypes"

// Translator instances are reused per language pair; creating one is costly.
const translators = new Map<string, Promise<AITranslator>>()

const isNotAllowed = (e: unknown): boolean =>
  e instanceof DOMException && e.name === "NotAllowedError"

// Fail when the download makes no progress, instead of loading forever.
export const CREATE_STALL_TIMEOUT_MS = 15_000

export async function getTranslator(
  sourceLanguage: string,
  targetLanguage: string,
  onProgress?: (fraction: number) => void,
): Promise<AITranslator> {
  const key = `${sourceLanguage}>${targetLanguage}`
  const cached = translators.get(key)
  if (cached) return cached

  const promise = new Promise<AITranslator>((resolve, reject) => {
    // Abort create() on a stall too, so that the browser does not keep a
    // pending creation (and its download) that later ones may wait behind.
    const controller = new AbortController()
    let timer = 0
    const armTimer = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        reject(new HoverCardError("failed", "Model download stalled"))
        controller.abort()
      }, CREATE_STALL_TIMEOUT_MS)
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
            onProgress?.(e.loaded)
          })
        },
      })
      .then(resolve, reject)
      .finally(() => window.clearTimeout(timer))
  })
  translators.set(key, promise)
  // Drop failed attempts so that a later click (user activation) can retry.
  promise.catch(() => translators.delete(key))
  return promise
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

  let translator: AITranslator
  try {
    const availability = await Translator.availability({
      sourceLanguage,
      targetLanguage,
    })
    logHoverCard("availability:", `${sourceLanguage}>${targetLanguage}`, {
      availability,
    })
    if (availability === "unavailable") return null
    translator = await getTranslator(sourceLanguage, targetLanguage, onProgress)
  } catch (e) {
    logHoverCard("create() failed:", e)
    if (e instanceof HoverCardError) throw e
    if (isNotAllowed(e)) {
      throw new HoverCardError("needsActivation", String(e), { cause: e })
    }
    throw new HoverCardError("failed", String(e), { cause: e })
  }
  return Promise.all(
    texts.map((text) => translator.translate(text, { signal })),
  )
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

  async isAvailable() {
    const available = typeof Translator !== "undefined"
    logHoverCard("Translator API exposed:", available, {
      languageDetector: typeof LanguageDetector !== "undefined",
    })
    return available
  },

  async run(input, { signal, ctx }) {
    const candidates = await detectLanguageCandidates(
      input.text,
      signal,
      ctx.pageLang,
    )
    const targetLanguage = toTranslatorLanguage(ctx.targetLanguage)

    // Use the most likely source language that can be translated.
    // A guess may be wrong for short text, so an unsupported pair moves on
    // to the next candidate instead of failing. A language detected from
    // the text is not replaced by a guess: translating Icelandic as
    // English would return the text as it is.
    let sourceLanguage: string | null = null
    for (const candidate of candidates) {
      signal.throwIfAborted()
      const source = toTranslatorLanguage(candidate.language)
      if (source === targetLanguage) {
        throw new HoverCardError(
          "notApplicable",
          `Already in user's language (${candidate.source})`,
        )
      }
      const availability = await Translator!.availability({
        sourceLanguage: source,
        targetLanguage,
      })
      logHoverCard("availability:", `${source}>${targetLanguage}`, {
        availability,
        source: candidate.source,
        userActivation: JSON.stringify({
          isActive: navigator.userActivation?.isActive,
          hasBeenActive: navigator.userActivation?.hasBeenActive,
        }),
      })
      if (availability !== "unavailable") {
        sourceLanguage = source
        break
      }
      if (isDetected(candidate)) {
        throw new HoverCardError(
          "unsupported",
          `Detected ${source} is not supported to ${targetLanguage}`,
          { sourceLanguage: source },
        )
      }
    }
    if (sourceLanguage == null) {
      throw new HoverCardError(
        "unsupported",
        candidates.length === 0
          ? "Source language not detected"
          : `No supported pair to ${targetLanguage}`,
      )
    }

    let translator: AITranslator
    try {
      translator = await getTranslator(
        sourceLanguage,
        targetLanguage,
        ctx.onProgress,
      )
    } catch (e) {
      logHoverCard("create() failed:", e)
      if (e instanceof HoverCardError) throw e
      if (isNotAllowed(e)) {
        throw new HoverCardError("needsActivation", String(e), { cause: e })
      }
      throw new HoverCardError("failed", String(e), { cause: e })
    }

    const started = performance.now()
    const text = await translator.translate(input.text, { signal })
    logHoverCard("translated in", Math.round(performance.now() - started), "ms")

    return { text, sourceLanguage, targetLanguage }
  },
}
