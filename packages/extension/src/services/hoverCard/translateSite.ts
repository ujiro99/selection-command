import { toTranslatorLanguage } from "./language"

/**
 * Opening a translation site (Google Translate) as the last resort of the
 * translate provider, when the Translator API cannot translate the text.
 */

/**
 * Command id of the popup window that shows the translation site.
 * It is not a saved command, so the window size is not kept.
 */
export const TRANSLATE_SITE_POPUP_ID = "hoverCard:translateSite"

/** Longest text Google Translate accepts in its URL. */
export const TRANSLATE_SITE_MAX_LENGTH = 5000

// Google Translate codes that differ from the Translator API's.
const GOOGLE_LANGUAGE_CODES: Record<string, string> = {
  zh: "zh-CN",
  "zh-Hant": "zh-TW",
}

/** Google Translate page that translates the text into the language. */
export function googleTranslateUrl(
  text: string,
  targetLanguage: string,
): string {
  const tl = toTranslatorLanguage(targetLanguage)
  const params = new URLSearchParams({
    sl: "auto",
    tl: GOOGLE_LANGUAGE_CODES[tl] ?? tl,
    text,
    op: "translate",
  })
  return `https://translate.google.com/?${params}`
}
