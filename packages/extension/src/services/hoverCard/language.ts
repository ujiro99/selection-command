import { logHoverCard } from "./log"

// Deprecated codes that detectors still return, e.g. CLD's "iw".
const DEPRECATED_CODES: Record<string, string> = {
  iw: "he",
  in: "id",
}

/**
 * Normalize a BCP 47 tag to the form the Translator API expects.
 * The API uses base language codes, except for Traditional Chinese ("zh-Hant").
 */
export function toTranslatorLanguage(tag: string): string {
  const parts = tag.replace("_", "-").split("-")
  const lower = parts[0].toLowerCase()
  const base = DEPRECATED_CODES[lower] ?? lower
  if (base === "zh") {
    const rest = parts.slice(1).map((p) => p.toLowerCase())
    const isTraditional = rest.some((p) =>
      ["hant", "tw", "hk", "mo"].includes(p),
    )
    return isTraditional ? "zh-Hant" : "zh"
  }
  return base
}

/** Value of the target language setting that follows the UI language. */
export const HOVER_CARD_SYSTEM_LANGUAGE = "system"

// Codes that Intl.DisplayNames does not name as the Translator API means.
const DISPLAY_CODES: Record<string, string> = {
  // "zh" alone is named "Chinese"; the Translator API means Simplified.
  zh: "zh-Hans",
}

/** The code to name a language by, or to name it in its own language. */
export function displayCode(code: string): string {
  return DISPLAY_CODES[code] ?? code
}

/** Name of a language, in the display language; the code if unknown. */
export function languageName(code: string, displayLanguage: string): string {
  try {
    return (
      new Intl.DisplayNames([displayLanguage], { type: "language" }).of(
        displayCode(code),
      ) ?? code
    )
  } catch {
    return code
  }
}

/**
 * Languages offered as the translation target: those the Translator API
 * supports, as listed in
 * https://developer.chrome.com/docs/ai/translator-api#supported-languages
 */
export const HOVER_CARD_TARGET_LANGUAGES = [
  "ar",
  "bg",
  "bn",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "es",
  "fi",
  "fr",
  "hi",
  "hr",
  "hu",
  "id",
  "he",
  "it",
  "ja",
  "kn",
  "ko",
  "lt",
  "mr",
  "nl",
  "no",
  "pl",
  "pt",
  "ro",
  "ru",
  "sk",
  "sl",
  "sv",
  "ta",
  "te",
  "th",
  "tr",
  "uk",
  "vi",
  "zh",
  "zh-Hant",
] as const

export type DetectedLanguage = {
  language: string
  /**
   * How the language was found. "chrome.i18n" and "LanguageDetector" are
   * detections of the text; "chrome.i18nGuess" is CLD's guess that it does
   * not call reliable; the others are guesses from the context.
   */
  source:
    | "chrome.i18n"
    | "chrome.i18nGuess"
    | "LanguageDetector"
    | "pageLang"
    | "userLanguage"
    | "fallback"
}

/**
 * Whether the language was detected from the text itself with confidence,
 * rather than guessed. A detected language is not replaced by a guess.
 */
export const isDetected = (candidate: DetectedLanguage): boolean =>
  candidate.source === "chrome.i18n" || candidate.source === "LanguageDetector"

type I18nDetection = { language: string; reliable: boolean }

/**
 * Below this length, CLD's guess is close to random.
 * Measured on Chromium: "hello" -> sr, "test" -> ko, "computer" -> nl,
 * "chrome extension" -> fr, each with percentage 100 and isReliable false.
 * Note that `percentage` is the share of the text in that language,
 * not a confidence, so it is 100 for almost any short text.
 */
const SHORT_TEXT_LENGTH = 25

// Minimum confidence to accept LanguageDetector's top result.
const LANGUAGE_DETECTOR_MIN_CONFIDENCE = 0.5

/**
 * Scripts of languages not written in the Latin script.
 * Languages missing here are assumed to use the Latin script.
 */
const LANGUAGE_SCRIPTS: Record<string, RegExp> = {
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  zh: /\p{Script=Han}/u,
  ko: /[\p{Script=Hangul}\p{Script=Han}]/u,
  ru: /\p{Script=Cyrillic}/u,
  uk: /\p{Script=Cyrillic}/u,
  be: /\p{Script=Cyrillic}/u,
  bg: /\p{Script=Cyrillic}/u,
  mk: /\p{Script=Cyrillic}/u,
  kk: /\p{Script=Cyrillic}/u,
  ky: /\p{Script=Cyrillic}/u,
  mn: /\p{Script=Cyrillic}/u,
  tg: /\p{Script=Cyrillic}/u,
  // Serbian is written in both Cyrillic and Latin.
  sr: /[\p{Script=Cyrillic}\p{Script=Latin}]/u,
  el: /\p{Script=Greek}/u,
  ar: /\p{Script=Arabic}/u,
  fa: /\p{Script=Arabic}/u,
  ur: /\p{Script=Arabic}/u,
  ps: /\p{Script=Arabic}/u,
  he: /\p{Script=Hebrew}/u,
  iw: /\p{Script=Hebrew}/u,
  yi: /\p{Script=Hebrew}/u,
  hi: /\p{Script=Devanagari}/u,
  mr: /\p{Script=Devanagari}/u,
  ne: /\p{Script=Devanagari}/u,
  bn: /\p{Script=Bengali}/u,
  pa: /\p{Script=Gurmukhi}/u,
  gu: /\p{Script=Gujarati}/u,
  ta: /\p{Script=Tamil}/u,
  te: /\p{Script=Telugu}/u,
  kn: /\p{Script=Kannada}/u,
  ml: /\p{Script=Malayalam}/u,
  si: /\p{Script=Sinhala}/u,
  th: /\p{Script=Thai}/u,
  lo: /\p{Script=Lao}/u,
  km: /\p{Script=Khmer}/u,
  my: /\p{Script=Myanmar}/u,
  ka: /\p{Script=Georgian}/u,
  hy: /\p{Script=Armenian}/u,
  am: /\p{Script=Ethiopic}/u,
}
const LATIN = /\p{Script=Latin}/u
const LETTER = /\p{L}/u

/**
 * Whether the text could be written in the language, judged by its script.
 * Rejects e.g. "ja" for "hello" and "en" for "こんにちは".
 * Text without letters (numbers, symbols) is compatible with any language.
 */
function isScriptCompatible(language: string, text: string): boolean {
  if (!LETTER.test(text)) return true
  const base = language.replace("_", "-").split("-")[0].toLowerCase()
  return (LANGUAGE_SCRIPTS[base] ?? LATIN).test(text)
}

const detectWithI18n = (text: string): Promise<I18nDetection | null> =>
  new Promise((resolve) => {
    if (!chrome?.i18n?.detectLanguage) return resolve(null)
    chrome.i18n.detectLanguage(text, (result) => {
      logHoverCard(
        "chrome.i18n.detectLanguage:",
        JSON.stringify({ text: text.slice(0, 60), result }),
      )
      const top = result?.languages?.[0]
      // "und" means undetermined.
      if (top && top.language !== "und") {
        resolve({ language: top.language, reliable: result.isReliable })
      } else {
        resolve(null)
      }
    })
  })

// One detector is reused for the page, as creating one loads its model.
let detector: Promise<AILanguageDetector> | null = null

const getDetector = (factory: NonNullable<typeof LanguageDetector>) => {
  if (detector == null) {
    // Not cancelled with a load's signal, as later loads share it.
    const created = factory.create()
    created.catch(() => {
      if (detector === created) detector = null
    })
    detector = created
  }
  return detector
}

if (typeof window !== "undefined") {
  // A page restored from the back/forward cache creates it again on use.
  window.addEventListener("pagehide", () => {
    detector?.then(
      (d) => d.destroy(),
      () => {},
    )
    detector = null
  })
}

const detectWithBuiltinAi = async (
  text: string,
  signal: AbortSignal,
): Promise<string | null> => {
  if (typeof LanguageDetector === "undefined") return null
  // Only use it when ready; creating it otherwise may need a user gesture.
  if ((await LanguageDetector.availability()) !== "available") return null
  const [top] = await (
    await getDetector(LanguageDetector)
  ).detect(text, { signal })
  logHoverCard("LanguageDetector:", JSON.stringify(top))
  if (!top || top.detectedLanguage === "und") return null
  return top.confidence >= LANGUAGE_DETECTOR_MIN_CONFIDENCE
    ? top.detectedLanguage
    : null
}

const userLanguages = (): string[] =>
  typeof navigator !== "undefined" ? [...(navigator.languages ?? [])] : []

/**
 * Detect the source language of the text, as candidates in priority order.
 * The caller should use the first one that it can translate.
 *
 * 1. CLD (chrome.i18n.detectLanguage) needs no model download. It is used
 *    first when reliable.
 * 2. LanguageDetector, when its model is ready and it is confident.
 * 3. CLD's guess that it does not call reliable, when the text is long
 *    enough. It is often right ("fr" for a French sentence), but not always
 *    ("lb" with 100% for "Goals, the goal frame in association football"),
 *    so it is tried but not trusted: an unsupported pair moves on.
 * 4. The page language: a short selection is most likely in it.
 * 5. The user's languages (Accept-Language), then English.
 * 6. CLD's guess for short text, as the last resort.
 *
 * Candidates whose script does not match the text are dropped,
 * e.g. the page language "ja" for an English word on a Japanese page.
 */
export async function detectLanguageCandidates(
  text: string,
  signal: AbortSignal,
  pageLang?: string,
): Promise<DetectedLanguage[]> {
  const candidates: DetectedLanguage[] = []
  const seen = new Set<string>()
  const add = (
    language: string | null | undefined,
    source: DetectedLanguage["source"],
  ) => {
    if (!language) return
    const key = toTranslatorLanguage(language)
    if (seen.has(key) || !isScriptCompatible(language, text)) return
    seen.add(key)
    candidates.push({ language, source })
  }

  const i18n = await detectWithI18n(text)
  const isShort = text.length < SHORT_TEXT_LENGTH
  const reliable = i18n != null && i18n.reliable
  if (reliable) add(i18n.language, "chrome.i18n")

  if (!reliable) {
    const ai = await detectWithBuiltinAi(text, signal).catch(() => null)
    add(ai, "LanguageDetector")
    if (i18n && !isShort) add(i18n.language, "chrome.i18nGuess")
  }

  add(pageLang, "pageLang")
  for (const lang of userLanguages()) add(lang, "userLanguage")
  add("en", "fallback")
  // Already added above for long text; `add` skips it then.
  if (i18n && !reliable) add(i18n.language, "chrome.i18nGuess")

  logHoverCard("language candidates:", JSON.stringify(candidates))
  return candidates
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  isScriptCompatible,
}
