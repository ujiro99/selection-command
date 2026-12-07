/**
 * Longest text translated on-device. Longer text takes long to translate,
 * so the translation site is offered instead.
 */
export const TRANSLATE_MAX_LENGTH = 2000

export type TranslateInput = {
  text: string
}

export type TranslateOutput = {
  text: string
  sourceLanguage: string
  targetLanguage: string
}

/** A link to a translation site, when the text cannot be translated here. */
export type TranslateSiteOutput = {
  /** The page that shows the translation. */
  siteUrl: string
  text: string
  targetLanguage: string
  /** Why the text was not translated here, when it is not unsupported. */
  reason?: "tooLong"
}
