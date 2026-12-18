import { getSelectionText, isInputOrTextarea } from "@/services/dom"
import type { TextBlock } from "./textBlocks"

/*
 * Reads the structure of the selection on the page (in the content script),
 * for the hover card window, which is not that page.
 */

const BULLET = "•"

// Elements that start a block of their own, whatever their style.
const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "CAPTION",
  "DD",
  "DETAILS",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TR",
  "UL",
])

// A row is one block: its cells are joined with a separator.
const CELL_TAGS = new Set(["TD", "TH"])
const CELL_SEPARATOR = " | "

// Text that is not shown as text.
const SKIP_SELECTOR = "script,style,noscript,template,textarea,select"

const HEADING = /^H([1-6])$/

/**
 * Whether the element lays out as a block: a block tag, or a style that is
 * not inline, e.g. an item of a flex container.
 * Cells are not: the row is the block.
 */
function isBlockElement(el: Element): boolean {
  if (CELL_TAGS.has(el.tagName)) return false
  if (BLOCK_TAGS.has(el.tagName)) return true
  const display = el.ownerDocument.defaultView?.getComputedStyle(el).display
  if (display == null || display === "") return false
  return !display.startsWith("inline") && display !== "contents"
}

/** Whether the text of the element is shown, as Selection.toString() does. */
function isVisible(el: Element): boolean {
  // checkVisibility is not in every environment, e.g. jsdom.
  const check = (el as Element & { checkVisibility?: () => boolean })
    .checkVisibility
  return check == null ? true : check.call(el)
}

/** The nearest block element of the node, or null outside any. */
function blockOf(node: Node): Element | null {
  let el = node.parentElement
  while (el != null && !isBlockElement(el)) el = el.parentElement
  return el
}

/** Number of lists the item is in, 1 for a top-level one. */
function listDepth(li: Element): number {
  let depth = 0
  for (let el = li.parentElement; el != null; el = el.parentElement) {
    if (el.tagName === "UL" || el.tagName === "OL") depth++
  }
  return Math.max(depth, 1)
}

/**
 * The marker the page shows for the item, e.g. "•" or "3.", or undefined
 * when it shows none, e.g. in a menu made of a list.
 */
function listMarker(li: Element): string | undefined {
  const style = li.ownerDocument.defaultView?.getComputedStyle(li)
  if (style?.listStyleType === "none") return undefined
  const list = li.parentElement
  if (list?.tagName !== "OL") return BULLET
  const own = Number.parseInt(li.getAttribute("value") ?? "", 10)
  if (!Number.isNaN(own)) return `${own}.`
  const start = Number.parseInt(list.getAttribute("start") ?? "", 10)
  let index = 0
  for (let el = li.previousElementSibling; el; el = el.previousElementSibling) {
    if (el.tagName === "LI") index++
  }
  return `${(Number.isNaN(start) ? 1 : start) + index}.`
}

// No key for no marker, so that the blocks compare as JSON.
const withMarker = (marker: string | undefined) =>
  marker == null ? {} : { marker }

const normalize = (text: string) => text.replace(/\s+/g, " ").trim()

type Group = {
  /** The block element, null outside any. */
  block: Element | null
  /** The cell of the last text, to separate the cells of a row. */
  cell: Element | null
  text: string
}

/** The selected part of a text node. */
function selectedText(node: Text, range: Range): string {
  const start = node === range.startContainer ? range.startOffset : 0
  const end = node === range.endContainer ? range.endOffset : node.data.length
  return node.data.slice(start, end)
}

/** Text of the range, grouped by the block it is in, in document order. */
function groupText(range: Range): Group[] {
  const root = range.commonAncestorContainer
  const doc = root.ownerDocument ?? (root as Document)
  const groups: Group[] = []
  let current: Group | null = null
  // A <br> ends the line: the text after it is another group.
  let lineBreak = false

  const visit = (node: Node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as Element).tagName === "BR" && range.intersectsNode(node)) {
        lineBreak = true
      }
      return
    }
    const text = node as Text
    const parent = text.parentElement
    if (parent == null || parent.closest(SKIP_SELECTOR) != null) return
    if (!isVisible(parent) || !range.intersectsNode(text)) return
    const value = selectedText(text, range)
    if (value === "") return
    const block = blockOf(text)
    const cell = parent.closest("td,th")
    if (current == null || current.block !== block || lineBreak) {
      current = { block, cell, text: value }
      groups.push(current)
    } else {
      if (cell !== current.cell) current.text += CELL_SEPARATOR
      current.text += value
      current.cell = cell
    }
    lineBreak = false
  }

  if (root.nodeType === Node.TEXT_NODE) {
    visit(root)
    return groups
  }
  const walker = doc.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  )
  for (let node = walker.nextNode(); node != null; node = walker.nextNode()) {
    visit(node)
  }
  return groups
}

/**
 * The blocks of the text in the range: headings, list items (with the
 * markers the page shows) and paragraphs. Whitespace is collapsed, as on
 * the page, except in preformatted text, whose lines are blocks of their own.
 */
function blocksFromRange(range: Range): TextBlock[] {
  const blocks: TextBlock[] = []
  // Items whose marker is shown: the text after a nested list continues
  // the item without one.
  const marked = new Set<Element>()

  for (const { block, text } of groupText(range)) {
    const heading = block?.closest("h1,h2,h3,h4,h5,h6")
    const li = block?.closest("li")
    const pre = block?.closest("pre") != null
    const lines = pre ? text.split("\n") : [text]

    for (const line of lines) {
      const value = normalize(line)
      if (value === "") continue
      if (heading != null) {
        const level = Number(HEADING.exec(heading.tagName)?.[1] ?? 1)
        blocks.push({ kind: "heading", text: value, level })
      } else if (li != null && !marked.has(li)) {
        marked.add(li)
        blocks.push({
          kind: "listItem",
          text: value,
          depth: listDepth(li),
          ...withMarker(listMarker(li)),
        })
      } else if (li != null) {
        blocks.push({ kind: "paragraph", text: value, depth: listDepth(li) })
      } else {
        blocks.push({ kind: "paragraph", text: value })
      }
    }
  }
  return blocks
}

/** Whether the blocks have more than one paragraph's structure. */
const isPlain = (blocks: TextBlock[]) =>
  blocks.length <= 1 && blocks.every((b) => b.kind === "paragraph" && !b.depth)

/**
 * Blocks of the current selection, when it is the given text. Runs in the
 * content script, on the page the text was selected on.
 * Returns undefined when the structure adds nothing (a single paragraph),
 * the selection is in a text field, or the text is longer than maxLength:
 * such text is not translated here.
 */
export function getSelectionBlocks(
  text: string,
  maxLength: number,
): TextBlock[] | undefined {
  if (isInputOrTextarea(document.activeElement)) return undefined
  const selected = getSelectionText()
  // The selection changed since the text was read.
  if (selected === "" || selected !== text.trim()) return undefined
  if (selected.length > maxLength) return undefined
  const s = document.getSelection()
  if (s == null || s.rangeCount === 0) return undefined
  const range = s.getRangeAt(0)
  if (range.collapsed) return undefined
  const blocks = blocksFromRange(range)
  return isPlain(blocks) ? undefined : blocks
}
