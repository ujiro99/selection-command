import { normalizeObject } from "@shared"
import type { HoverCardBackend, HoverCardProvider } from "../types"
import { TEXT_STYLE_PROVIDER_ID } from "../providerIds"
import { TextStyleResult } from "@/components/hoverCard/TextStyleResult"

/**
 * The styles are read on the page, with the selection (see readSelection):
 * the window only shows them.
 */
const pageStylesBackend: HoverCardBackend<FontCSS, FontCSS> = {
  id: "pageStyles",
  isAvailable: async () => true,
  run: async (input) => input,
}

/** The font styles of the selected text, for "Get Text Styles" (#629). */
export const textStyleProvider: HoverCardProvider<FontCSS, FontCSS> = {
  id: TEXT_STYLE_PROVIDER_ID,

  // Any selection applies; its styles are missing only without one.
  match(_selectionText, ctx) {
    return ctx.textStyle ?? null
  },

  backends: [pageStylesBackend],

  cacheKey(input) {
    return JSON.stringify(normalizeObject(input))
  },

  render(output) {
    return <TextStyleResult styles={output} />
  },

  messages: {
    loading: "HoverCard_textStyle_loading",
    empty: "HoverCard_textStyle_empty",
  },
}
