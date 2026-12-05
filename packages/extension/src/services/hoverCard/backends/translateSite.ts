import { googleTranslateUrl } from "../translateSite"
import type { HoverCardBackend } from "../types"
import type {
  TranslateInput,
  TranslateSiteOutput,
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
  runsAfter: ["unavailable", "unsupported"],

  async isAvailable() {
    return true
  },

  async run(input, { ctx }) {
    return {
      siteUrl: googleTranslateUrl(input.text, ctx.targetLanguage),
      text: input.text,
      targetLanguage: ctx.targetLanguage,
    }
  },
}
