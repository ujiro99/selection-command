import { styleKey, type InlineStyle, type TextSpan } from "./textBlocks"

/*
 * Inline styles through the Translator API, which takes plain text: the
 * styles are given as Markdown marks, which it mostly keeps around the
 * translated words, and inline code as numbered placeholders, since it
 * translates the code itself and turns backquotes into other quotes.
 * It may still drop or misplace a mark, so the result is checked: the caller
 * translates the text without the marks when it does not fit.
 */

const MARKS = [
  ["bold", "**"],
  ["strike", "~~"],
  ["italic", "*"],
] as const

/** Text that would be read as a mark or a placeholder. */
const RESERVED = /\*|~~|\{\{|\}\}/
// "**" before "*". A space may be added in a placeholder.
const TOKEN = /(\*\*|~~|\*|\{\{\s*\d+\s*\}\})/

export type InlineMarkup = {
  /** The text with marks and placeholders. */
  text: string
  /** The code of each placeholder: {{1}} is the first one. */
  codes: string[]
}

const styleOf = ({ bold, italic, strike }: TextSpan): InlineStyle => ({
  ...(bold && { bold }),
  ...(italic && { italic }),
  ...(strike && { strike }),
})

/** The styles that both have. */
const commonStyle = (a?: InlineStyle, b?: InlineStyle): InlineStyle => ({
  ...(a?.bold && b?.bold && { bold: true }),
  ...(a?.italic && b?.italic && { italic: true }),
  ...(a?.strike && b?.strike && { strike: true }),
})

/** The style of the whole text when it has only one, or null. */
export function uniformStyle(spans: TextSpan[]): InlineStyle | null {
  const [first, ...rest] = spans.filter((s) => s.text.trim() !== "")
  if (first == null) return null
  if (rest.some((s) => styleKey(s) !== styleKey(first))) return null
  return { ...styleOf(first), ...(first.code && { code: true }) }
}

/** Marks that turn the styles of one text into those of the next. */
const marksBetween = (from: InlineStyle, to: InlineStyle) =>
  MARKS.filter(([style]) => !from[style] !== !to[style])
    .map(([, mark]) => mark)
    .join("")

/**
 * The spans as one text with marks, or null when the text has characters of
 * its own that would be read as marks.
 */
export function toMarkup(spans: TextSpan[]): InlineMarkup | null {
  const codes: string[] = []
  // Spaces are apart from the words: a mark must touch a word, not a space.
  const parts: { text: string; style: InlineStyle | null }[] = []
  for (const span of spans) {
    if (span.code) {
      codes.push(span.text)
      parts.push({ text: `{{${codes.length}}}`, style: styleOf(span) })
      continue
    }
    if (RESERVED.test(span.text)) return null
    const [, before, words, after] = /^(\s*)(.*?)(\s*)$/s.exec(span.text)!
    if (before) parts.push({ text: before, style: null })
    if (words) parts.push({ text: words, style: styleOf(span) })
    if (after) parts.push({ text: after, style: null })
  }

  let text = ""
  let current: InlineStyle = {}
  parts.forEach((part, i) => {
    const style =
      part.style ??
      commonStyle(current, parts.slice(i + 1).find((p) => p.style)?.style ?? {})
    text += marksBetween(current, style) + part.text
    current = style
  })
  return { text: text + marksBetween(current, {}), codes }
}

const countTokens = (text: string) => {
  const counts = new Map<string, number>()
  for (const token of text.split(TOKEN).filter((_, i) => i % 2 === 1)) {
    const key = token.replace(/\s/g, "")
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/**
 * The spans of a translated markup, or null when the marks or placeholders
 * are not all there, or do not enclose any text.
 */
export function fromMarkup(
  translated: string,
  markup: InlineMarkup,
): TextSpan[] | null {
  const expected = countTokens(markup.text)
  const actual = countTokens(translated)
  if (expected.size !== actual.size) return null
  for (const [token, count] of expected) {
    if (actual.get(token) !== count) return null
  }

  const spans: TextSpan[] = []
  const style: InlineStyle = {}
  // Whether there is text since each open mark.
  const filled = { bold: false, italic: false, strike: false }
  const push = (span: TextSpan) => {
    spans.push(span)
    if (span.text.trim() !== "") {
      filled.bold = filled.italic = filled.strike = true
    }
  }
  for (const [i, part] of translated.split(TOKEN).entries()) {
    if (part === "") continue
    if (i % 2 === 0) {
      // A part of a broken mark, e.g. "~" or "}}".
      if (RESERVED.test(part)) return null
      if (part.includes("~") && !markup.text.replaceAll("~~", "").includes("~"))
        return null
      push({ text: part, ...style })
      continue
    }
    const mark = MARKS.find(([, m]) => m === part)
    if (mark == null) {
      const code = markup.codes[Number(part.replace(/\D/g, "")) - 1]
      push({ text: code, ...style, code: true })
      continue
    }
    const [name] = mark
    if (style[name]) {
      if (!filled[name]) return null
      delete style[name]
    } else {
      style[name] = true
      filled[name] = false
    }
  }
  return Object.keys(style).length === 0 ? spans : null
}
