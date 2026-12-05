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
}
