import { getSelectionText, isInputOrTextarea } from "@/services/dom"
import { TRANSLATE_MAX_LENGTH } from "./providers/translateTypes"
import type { HoverCardSelection } from "./selection"
import {
  spansText,
  styleKey,
  type InlineStyle,
  type TextBlock,
  type TextSpan,
} from "./textBlocks"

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

// Text that is not shown as text, the readings of ruby, which repeat the words
// they are on, and the fallback of embedded content, e.g. "Your browser does
// not support the video tag.", which checkVisibility takes as shown.
const SKIP_SELECTOR = [
  "script,style,noscript,template,textarea,select",
  "rt,rp",
  "video,audio,canvas,iframe,progress,meter",
].join(",")

const computedStyle = (el: Element): CSSStyleDeclaration | undefined =>
  el.ownerDocument.defaultView?.getComputedStyle(el)

// Values of display, other than "inline-*", that stay in the line of the text.
const IN_LINE_DISPLAY = /^(inline|contents|ruby|math$)/

/**
 * Whether the element lays out as a block: a block tag, or a style that is
 * not inline, e.g. an item of a flex container.
 * Cells are not: the row is the block.
 */
function isBlockElement(el: Element): boolean {
  if (CELL_TAGS.has(el.tagName)) return false
  if (BLOCK_TAGS.has(el.tagName)) return true
  // The parts of a formula are blocks in their style, e.g. <mi>.
  if (el.parentElement?.closest("math") != null) return false
  const style = computedStyle(el)
  if (!style?.display) return false
  // A float is a block in its style, but the text goes on, e.g. a drop cap.
  if (style.cssFloat && style.cssFloat !== "none") return false
  return !IN_LINE_DISPLAY.test(style.display)
}

/** Whether the text of the element is shown, as Selection.toString() does. */
function isVisible(el: Element): boolean {
  if (/^(hidden|collapse)$/.test(computedStyle(el)?.visibility ?? "")) {
    return false
  }
  // An element with "display: contents" has no box, which checkVisibility
  // takes as hidden: the box its text is in tells.
  let box = el
  while (box.parentElement && computedStyle(box)?.display === "contents") {
    box = box.parentElement
  }
  // checkVisibility is not in every environment, e.g. jsdom.
  return box.checkVisibility?.() ?? true
}

/** Whether the node is a <br> that breaks the line, not one with no box. */
function isLineBreak(el: Element): boolean {
  return el.tagName === "BR" && (el.checkVisibility?.() ?? true)
}

/** Whether the line breaks in the text of the element are shown as such. */
function keepsLineBreaks(el: Element): boolean {
  return /^(pre|break-spaces)/.test(computedStyle(el)?.whiteSpace ?? "")
}

/**
 * Whether the element is only for screen readers: out of the flow, and
 * shrunk or clipped to nothing, e.g. the "[Highlight start]" that Google
 * puts around a highlight.
 */
function isScreenReaderOnly(el: Element): boolean {
  const style = computedStyle(el)
  if (style == null || !/^(absolute|fixed)$/.test(style.position)) return false
  const shrunk = [style.width, style.height].some((v) => parseFloat(v) <= 1)
  if (shrunk && /hidden|clip/.test(style.overflow)) return true
  // All the edges are the same, e.g. "rect(0px, 0px, 0px, 0px)".
  return /^rect\((\S+),? \1,? \1,? \1\)$/.test(style.clip)
}

/** Results of isInScreenReaderOnly, for one read of the selection. */
type HiddenCache = Map<Element, boolean>

/** Whether the element, or one it is in, is only for screen readers. */
function isInScreenReaderOnly(el: Element | null, cache: HiddenCache): boolean {
  if (el == null) return false
  let hidden = cache.get(el)
  if (hidden == null) {
    hidden =
      isScreenReaderOnly(el) || isInScreenReaderOnly(el.parentElement, cache)
    cache.set(el, hidden)
  }
  return hidden
}

/**
 * Whether the text of the element is one the user sees and selects. Text
 * that cannot be selected is not in Selection.toString() either.
 */
function isSelectable(parent: Element, hidden: HiddenCache): boolean {
  if (computedStyle(parent)?.userSelect === "none") return false
  return !isInScreenReaderOnly(parent, hidden)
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

const intAttribute = (el: Element, name: string): number =>
  Number.parseInt(el.getAttribute(name) ?? "", 10)

/** The number of the item in an ordered list, as the page counts it. */
function listNumber(li: Element, list: Element): number {
  const step = list.hasAttribute("reversed") ? -1 : 1
  let index = 0
  for (let el: Element | null = li; el; el = el.previousElementSibling) {
    if (el.tagName !== "LI") continue
    // The items after one with a value count on from it.
    const own = intAttribute(el, "value")
    if (!Number.isNaN(own)) return own + index * step
    index++
  }
  const start = intAttribute(list, "start")
  const items = [...list.children].filter((el) => el.tagName === "LI")
  const first = Number.isNaN(start) ? (step < 0 ? items.length : 1) : start
  return first + (index - 1) * step
}

const ROMAN: [number, string][] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
]

function toRoman(value: number): string {
  let rest = value
  return ROMAN.map(([n, letters]) => {
    const count = Math.floor(rest / n)
    rest %= n
    return letters.repeat(count)
  }).join("")
}

/** "a" to "z", then "aa", "ab", ... */
function toLetters(value: number): string {
  let text = ""
  for (let n = value; n > 0; n = Math.floor((n - 1) / 26)) {
    text = String.fromCharCode(97 + ((n - 1) % 26)) + text
  }
  return text
}

/** The number in the list style, in digits for the less common ones. */
function formatNumber(value: number, listStyleType: string): string {
  const [, letterCase, system] =
    /^(lower|upper)-(alpha|latin|roman)$/.exec(listStyleType) ?? []
  // The page shows digits too for the numbers these cannot write.
  if (system == null || value < 1 || (system === "roman" && value > 3999)) {
    return `${value}`
  }
  const text = system === "roman" ? toRoman(value) : toLetters(value)
  return letterCase === "upper" ? text.toUpperCase() : text
}

/**
 * The marker the page shows for the item, e.g. "•" or "3.", or undefined
 * when it shows none, e.g. in a menu made of a list.
 */
function listMarker(li: Element): string | undefined {
  const { display, listStyleType = "" } = computedStyle(li) ?? {}
  if (listStyleType === "none") return undefined
  // Only the box of a list item has a marker, not e.g. a flex container.
  if (display && !display.includes("list-item")) return undefined
  const list = li.parentElement
  if (list?.tagName !== "OL") return BULLET
  return `${formatNumber(listNumber(li, list), listStyleType)}.`
}

const CODE_SELECTOR = "code,kbd,samp,tt"
const LINK_SELECTOR = "a[href],[role=link]"

/** Whether the text of the element is bold on the page. */
function isBold(el: Element): boolean {
  const style = computedStyle(el)
  const weight = Number.parseInt(style?.fontWeight ?? "", 10)
  // Browsers compute a number; jsdom does not.
  if (Number.isNaN(weight)) return el.closest("b,strong,h1,h2,h3") != null
  return weight >= 600
}

/** Whether the text of the element is italic on the page. */
function isItalic(el: Element): boolean {
  const style = computedStyle(el)
  return /^(italic|oblique)/.test(style?.fontStyle ?? "")
}

/**
 * The inline styles of the text in the element, which its block does not
 * have: the text of a heading is not bold in the heading.
 */
function inlineStyle(parent: Element, block: Element | null): InlineStyle {
  const style: InlineStyle = {}
  // The lines of a code block are translated as plain text.
  if (parent.closest("pre") != null) return style
  // The link may enclose the block, e.g. a heading in a card.
  if (parent.closest(LINK_SELECTOR) != null) style.link = true
  if (parent === block) return style
  if (isBold(parent) && !(block && isBold(block))) style.bold = true
  if (isItalic(parent) && !(block && isItalic(block))) style.italic = true
  for (let el: Element | null = parent; el && el !== block;) {
    // The line is drawn over the children, whose own style has none.
    const line = computedStyle(el)?.textDecorationLine ?? ""
    if (line.includes("line-through") || el.matches("s,del,strike")) {
      style.strike = true
    }
    if (el.matches(CODE_SELECTOR)) style.code = true
    el = el.parentElement
  }
  return style
}

/** Add the text, joined with the last span when it has the same style. */
function appendSpan(spans: TextSpan[], text: string, style: InlineStyle) {
  const last = spans.at(-1)
  if (last != null && styleKey(last) === styleKey(style)) last.text += text
  else spans.push({ text, ...style })
}

/** Split into lines, at the line breaks that the page shows. */
function splitLines(spans: TextSpan[]): TextSpan[][] {
  const lines: TextSpan[][] = [[]]
  for (const span of spans) {
    span.text.split("\n").forEach((text, i) => {
      if (i > 0) lines.push([])
      lines.at(-1)!.push({ ...span, text })
    })
  }
  return lines
}

/** Collapse the whitespace, also across the spans, and trim the ends. */
function normalize(spans: TextSpan[]): TextSpan[] {
  const result: TextSpan[] = []
  let afterSpace = true
  for (const { text, ...style } of spans) {
    let value = text.replace(/\s+/g, " ")
    if (afterSpace) value = value.trimStart()
    if (value === "") continue
    afterSpace = value.endsWith(" ")
    appendSpan(result, value, style)
  }
  const last = result.at(-1)
  if (last != null) last.text = last.text.trimEnd()
  return result.filter((s) => s.text !== "")
}

const isStyled = (spans: TextSpan[]) => spans.some((s) => styleKey(s) !== "")

type Group = {
  /** The block element, null outside any. */
  block: Element | null
  /** The cell of the last text, to separate the cells of a row. */
  cell: Element | null
  spans: TextSpan[]
}

/** The selected part of a text node. */
function selectedText(node: Text, range: Range): string {
  const start = node === range.startContainer ? range.startOffset : 0
  const end = node === range.endContainer ? range.endOffset : node.data.length
  return node.data.slice(start, end)
}

/** Text of the range, grouped by the block it is in, in document order. */
function groupText(range: Range): Group[] {
  const groups: Group[] = []
  const hidden: HiddenCache = new Map()
  let current: Group | null = null
  // A <br> ends the line: the text after it is another group.
  let lineBreak = false

  const visit = (node: Node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (isLineBreak(node as Element) && range.intersectsNode(node)) {
        lineBreak = true
      }
      return
    }
    const text = node as Text
    const parent = text.parentElement
    if (parent == null || !range.intersectsNode(text)) return
    if (parent.closest(SKIP_SELECTOR) != null || !isVisible(parent)) return
    let value = selectedText(text, range)
    if (value === "" || !isSelectable(parent, hidden)) return
    // The whitespace between the cells in the HTML is not a cell.
    if (parent.tagName === "TR" && value.trim() === "") return
    if (!keepsLineBreaks(parent)) value = value.replace(/\n/g, " ")
    const block = blockOf(text)
    const cell = parent.closest("td,th")
    const style = inlineStyle(parent, cell ?? block)
    if (current == null || current.block !== block || lineBreak) {
      current = { block, cell, spans: [{ text: value, ...style }] }
      groups.push(current)
    } else {
      if (cell !== current.cell) appendSpan(current.spans, CELL_SEPARATOR, {})
      appendSpan(current.spans, value, style)
      current.cell = cell
    }
    lineBreak = false
  }

  // Only the nodes in the range: its common ancestor may be the whole page.
  const walker = document.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  )
  walker.currentNode = range.startContainer
  for (
    let node: Node | null = walker.currentNode;
    node != null && range.comparePoint(node, 0) <= 0;
    node = walker.nextNode()
  ) {
    visit(node)
  }
  return groups
}

/**
 * The blocks of the text in the range: headings, list items (with the
 * markers the page shows) and paragraphs. Whitespace is collapsed, as on
 * the page, except where the page shows the line breaks of the text (e.g.
 * preformatted text), whose lines are blocks of their own.
 */
function blocksFromRange(range: Range): TextBlock[] {
  const blocks: TextBlock[] = []
  // Items whose marker is shown: the text after a nested list continues
  // the item without one.
  const marked = new Set<Element>()

  for (const { block, spans: groupSpans } of groupText(range)) {
    const heading = block?.closest("h1,h2,h3,h4,h5,h6")
    const li = block?.closest("li")

    for (const line of splitLines(groupSpans)) {
      const spans = normalize(line)
      if (spans.length === 0) continue
      const value = {
        text: spansText(spans),
        spans: isStyled(spans) ? spans : undefined,
      }
      const depth = li != null ? listDepth(li) : undefined
      const isFirst = li != null && !marked.has(li)
      const marker = isFirst ? listMarker(li) : undefined
      if (isFirst) marked.add(li)
      if (heading != null) {
        const level = Number(heading.tagName[1])
        // The heading of a list item has its marker, e.g. "1. Install".
        const item = marker != null ? { depth, marker } : {}
        blocks.push({ kind: "heading", ...value, level, ...item })
      } else if (isFirst) {
        blocks.push({ kind: "listItem", ...value, depth, marker })
      } else {
        blocks.push({ kind: "paragraph", ...value, depth })
      }
    }
  }
  // Only code is selected: translate it as text, as the user asks for it.
  if (blocks.every((b) => b.spans?.every((s) => s.code))) {
    return blocks.map(({ spans: _, ...block }) => block)
  }
  return blocks
}

/** Whether the blocks are no more than one paragraph without styles. */
const isPlain = (blocks: TextBlock[]) =>
  blocks.length <= 1 &&
  blocks.every((b) => b.kind === "paragraph" && !b.depth && !b.spans)

const withoutSpaces = (text: string) => text.replace(/\s+/g, "")

/** Whether the blocks have the same text as the selection. */
const hasSameText = (blocks: TextBlock[], selected: string) =>
  withoutSpaces(blocks.map((b) => b.text).join("")) === withoutSpaces(selected)

/**
 * Blocks of the current selection, when it is the given text. Runs in the
 * content script, on the page the text was selected on.
 * Returns undefined when the structure adds nothing (a single plain paragraph),
 * the selection is in a text field, or the text is too long to be
 * translated here.
 */
export function getSelectionBlocks(text: string): TextBlock[] | undefined {
  // Before reading the selection, which may be the whole page.
  if (text.trim().length > TRANSLATE_MAX_LENGTH) return undefined
  if (isInputOrTextarea(document.activeElement)) return undefined
  const selected = getSelectionText()
  // The selection changed since the text was read.
  if (selected === "" || selected !== text.trim()) return undefined
  const s = document.getSelection()
  if (s == null || s.rangeCount === 0) return undefined
  const range = s.getRangeAt(0)
  if (range.collapsed) return undefined
  const blocks = blocksFromRange(range)
  if (blocks.length === 0) return undefined
  // Plain blocks are used too when the selection has text that is not shown.
  return isPlain(blocks) && hasSameText(blocks, selected) ? undefined : blocks
}

/** The given text, selected on this page, with what else the card needs. */
export const readSelection = (text: string): HoverCardSelection => ({
  text,
  pageLang: document.documentElement.lang,
  blocks: getSelectionBlocks(text),
})
