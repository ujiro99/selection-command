/*
 * The structure of a selection (headings, list items, paragraphs), so that
 * a translation keeps it: the Translator API takes plain text, and joins the
 * lines of a text into one sentence.
 */

export type TextBlockKind = "heading" | "listItem" | "paragraph"

/** One block of the selected text, e.g. a heading or a list item. */
export type TextBlock = {
  kind: TextBlockKind
  text: string
  /** Level of a heading, 1 to 6. */
  level?: number
  /**
   * Nesting depth in lists: 1 in a top-level list. A paragraph has it when
   * it continues a list item, e.g. the second paragraph of the item.
   */
  depth?: number
  /**
   * Marker of a list item, e.g. "•" or "3.". Only the first block of an
   * item has one, and none when the page shows none.
   */
  marker?: string
}

/**
 * Blocks of a plain text, one paragraph per line: for a selection whose
 * structure is not known, e.g. in a text field.
 */
export function blocksFromText(text: string): TextBlock[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => ({ kind: "paragraph" as const, text: line }))
}

/** Whether two lists of blocks are the same. */
export function sameBlocks(
  a: TextBlock[] | undefined,
  b: TextBlock[] | undefined,
): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}
