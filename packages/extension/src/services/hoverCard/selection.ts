import { normalizeObject } from "@shared"
import type { TextBlock } from "./textBlocks"

/**
 * What the user selected on a page. Read on that page (see readSelection)
 * and passed on as one value, as the hover card window is not that page.
 */
export type HoverCardSelection = {
  text: string
  /** Language of the page (its lang attribute). */
  pageLang?: string
  /**
   * Structure of the text (headings, list items, inline styles), when it has
   * one.
   */
  blocks?: TextBlock[]
  /**
   * Font styles of the element the selection is in, for the text style
   * provider only: they are read on the page, as the window cannot.
   */
  textStyle?: FontCSS
}

/**
 * The selection as a string, to compare it by value; it parses back to the
 * selection. The keys are sorted, as storage does not keep their order.
 */
export const selectionKey = (selection: HoverCardSelection): string =>
  JSON.stringify(normalizeObject(selection))
