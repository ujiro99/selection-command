import { googleTranslateUrl, TRANSLATE_SITE_MAX_LENGTH } from "../translateSite"
import { HoverCardError, type HoverCardBackend } from "../types"
import { translatorSetupNeeded } from "../translatorSetup"
import {
  TRANSLATE_MAX_LENGTH,
  type TranslateInput,
  type TranslateSiteOutput,
} from "../providers/translateTypes"

/**
 * Last resort of the translate provider: a link that opens the text in
 * Google Translate. Nothing is sent until the user clicks the link.
 */
export const translateSiteBackend: HoverCardBackend<
  TranslateInput,
  TranslateSiteOutput
> = {
  id: "translateSite",

  // Only when the Translator API cannot translate the text at all.
  // A model that needs a click to download keeps asking for the click.
  runsAfter: ["unavailable", "unsupported", "tooLong"],

  async isAvailable() {
    return true
  },

  async run(input, { ctx }) {
    if (input.text.length > TRANSLATE_SITE_MAX_LENGTH) {
      throw new HoverCardError("tooLong", "Too long for the translation site")
    }
    if (input.text.length > TRANSLATE_MAX_LENGTH) {
      return {
        siteUrl: googleTranslateUrl(input.text, ctx.targetLanguage),
        reason: "tooLong",
      }
    }
    // The setup that would translate it here, e.g. on Opera.
    const setup = await translatorSetupNeeded(ctx.targetLanguage)
    return {
      siteUrl: googleTranslateUrl(input.text, ctx.targetLanguage),
      ...(setup != null && { setup }),
    }
  },
}
