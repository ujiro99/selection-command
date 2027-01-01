import type { TranslatorSetup } from "../translatorSetup"
export type DictionaryInput = {
  /** The word without surrounding punctuation. */
  word: string
}

export type DictionarySense = {
  /** In the user's language when it could be translated on-device. */
  text: string
  /** The English definition, when `text` is its translation. */
  original?: string
}

export type DictionaryEntry = {
  partOfSpeech: string
  senses: DictionarySense[]
}

export type DictionaryOutput = {
  word: string
  /** The base form, when the word is an inflected form ("running" -> "run"). */
  lemma?: string
  /** e.g. "present participle and gerund of run", possibly translated. */
  formOf?: string
  /** The word translated into the user's language. */
  gloss?: string
  sourceLanguage: string
  targetLanguage: string
  /** Empty when only the word translation is available. */
  entries: DictionaryEntry[]
  /** The full entry on the web. */
  url?: string
  /** What the browser needs to translate the definitions, e.g. on Opera. */
  setup?: TranslatorSetup
}
