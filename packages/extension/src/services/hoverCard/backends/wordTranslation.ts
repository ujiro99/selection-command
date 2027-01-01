import { HoverCardError, type HoverCardBackend } from "../types"
import { chromeTranslatorBackend } from "./chromeTranslator"
import type {
  DictionaryInput,
  DictionaryOutput,
} from "../providers/dictionaryTypes"

/**
 * Last resort of the dictionary: the word translated on-device.
 * Used when no dictionary entry is available.
 */
export const wordTranslationBackend: HoverCardBackend<
  DictionaryInput,
  DictionaryOutput
> = {
  id: "wordTranslation",

  isAvailable: (ctx) => chromeTranslatorBackend.isAvailable(ctx),

  async run(input, { signal, ctx }) {
    const word = input.word
    // A word is one block: nothing is shown before the translation.
    const output = await chromeTranslatorBackend.run(
      { text: word },
      { signal, ctx },
    )
    if (output.text.trim().toLowerCase() === word.toLowerCase()) {
      // The translator returned the word as is, e.g. a proper noun.
      throw new HoverCardError("notFound", "No translation")
    }
    return {
      word,
      gloss: output.text,
      sourceLanguage: output.sourceLanguage,
      targetLanguage: output.targetLanguage,
      entries: [],
    }
  },
}
