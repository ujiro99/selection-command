import type { TextBlock } from "../textBlocks"
import type { TranslatorSetup } from "../translatorSetup"

/**
 * Longest text translated on-device. Longer text takes long to translate,
 * so the translation site is offered instead.
 */
export const TRANSLATE_MAX_LENGTH = 2000

export type TranslateInput = {
  text: string
  /**
   * The text as blocks, translated one by one so that the translation keeps
   * the structure: the Translator API joins lines into one sentence.
   * Without them, each line of the text is a paragraph.
   */
  blocks?: TextBlock[]
}

export type TranslateOutput = {
  text: string
  /** The translated blocks, in the same structure as the input. */
  blocks: TextBlock[]
  sourceLanguage: string
  targetLanguage: string
}

/** A link to a translation site, when the text cannot be translated here. */
export type TranslateSiteOutput = {
  /** The page that shows the translation. */
  siteUrl: string
  /**
   * Why the text was not translated here, when it is not unsupported: too
   * long, or what the browser needs to translate it here, e.g. on Opera.
   */
  reason?: "tooLong" | TranslatorSetup
}
