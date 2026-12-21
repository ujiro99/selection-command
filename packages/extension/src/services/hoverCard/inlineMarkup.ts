import { styleKey, type InlineStyle, type TextSpan } from "./textBlocks"

/*
 * Inline styles through the Translator API, which takes plain text: the
 * styles are given as marks around the words, which it mostly keeps around
 * the translated ones, and inline code as numbered placeholders, since it
 * translates the code itself and turns backquotes into other quotes.
 * It may still drop or misplace a mark, so the result is checked: the caller
 * tries another notation when it does not fit.
 */

/** How the styles are marked. Which one is kept depends on the language. */
export type Notation = "markdown" | "tags"

// The link is the innermost: "**[text]**".
const STYLES = ["bold", "strike", "italic", "link"] as const
type StyleName = (typeof STYLES)[number]

/** The opening and closing mark of each style. */
const MARKS: Record<Notation, Record<StyleName, [string, string]>> = {
  markdown: {
    bold: ["**", "**"],
    strike: ["~~", "~~"],
    italic: ["*", "*"],
    // Without a URL, as "(...)" is often moved away from the brackets.
    link: ["[", "]"],
  },
  tags: {
    bold: ["<b>", "</b>"],
    strike: ["<s>", "</s>"],
    italic: ["<i>", "</i>"],
    link: ["<a>", "</a>"],
  },
}

type Syntax = {
  /** Text that would be read as a mark or a placeholder. */
  reserved: RegExp
  /** A mark or a placeholder. The case of a tag and spaces may change. */
  token: RegExp
}

const TAGS: Syntax = {
  reserved: /<\/?[abis]>|\{\{|\}\}/i,
  token: /(<\/?[abis]>|\{\{\s*\d+\s*\}\})/i,
}
// "**" before "*".
const MARKDOWN: Syntax = {
  reserved: /\*|~~|\{\{|\}\}/,
  token: /(\*\*|~~|\*|\{\{\s*\d+\s*\}\})/,
}
const MARKDOWN_WITH_LINKS: Syntax = {
  reserved: /[*[\]]|~~|\{\{|\}\}/,
  token: /(\*\*|~~|[*[\]]|\{\{\s*\d+\s*\}\})/,
}

/**
 * Brackets are marks only when there are links: a text may have its own
 * ("[1]"), and a translation may add some ("[保存] をクリック").
 */
const syntaxOf = (notation: Notation, hasLinks: boolean): Syntax => {
  if (notation === "tags") return TAGS
  return hasLinks ? MARKDOWN_WITH_LINKS : MARKDOWN
}

// What is left of a broken mark, unless the text has it by itself.
const MARK_CHARS = ["~", "<", ">"]

export type InlineMarkup = {
  /** The text with marks and placeholders. */
  text: string
  /** The code of each placeholder: {{1}} is the first one. */
  codes: string[]
  notation: Notation
  hasLinks: boolean
}

const styleOf = ({ bold, italic, strike, link }: TextSpan): InlineStyle => ({
  ...(bold && { bold }),
  ...(italic && { italic }),
  ...(strike && { strike }),
  ...(link && { link }),
})

/** The styles that both have, for the space between them. */
const commonStyle = (a?: InlineStyle, b?: InlineStyle): InlineStyle => ({
  ...(a?.bold && b?.bold && { bold: true }),
  ...(a?.italic && b?.italic && { italic: true }),
  ...(a?.strike && b?.strike && { strike: true }),
  ...(a?.link && b?.link && { link: true }),
})

/** The style of the whole text when it has only one, or null. */
export function uniformStyle(spans: TextSpan[]): InlineStyle | null {
  const [first, ...rest] = spans.filter((s) => s.text.trim() !== "")
  if (first == null) return null
  if (rest.some((s) => styleKey(s) !== styleKey(first))) return null
  return { ...styleOf(first), ...(first.code && { code: true }) }
}

/**
 * Marks that turn the open styles into the given ones, updating them.
 * Tags are closed and opened again where needed, so that they nest.
 */
function switchMarks(
  open: StyleName[],
  to: InlineStyle,
  notation: Notation,
): string {
  const marks = MARKS[notation]
  let text = ""
  const reopen: StyleName[] = []
  while (open.some((name) => !to[name])) {
    // Markdown marks need no nesting, and reopening makes them ambiguous.
    const index =
      notation === "tags"
        ? open.length - 1
        : open.findLastIndex((name) => !to[name])
    const [name] = open.splice(index, 1)
    text += marks[name][1]
    if (to[name]) reopen.unshift(name)
  }
  const added = STYLES.filter(
    (name) => to[name] && !open.includes(name) && !reopen.includes(name),
  )
  for (const name of [...reopen, ...added]) {
    text += marks[name][0]
    open.push(name)
  }
  return text
}

/**
 * The spans as one text with marks, or null when the text has characters of
 * its own that would be read as marks.
 */
export function toMarkup(
  spans: TextSpan[],
  notation: Notation,
): InlineMarkup | null {
  const codes: string[] = []
  const hasLinks = spans.some((s) => s.link)
  const { reserved } = syntaxOf(notation, hasLinks)
  // Spaces are apart from the words: a mark must touch a word, not a space.
  // null: the style is that of the words around it. It is in a link only when
  // it was: two links in a row are not one.
  const parts: { text: string; style: InlineStyle | null; link?: boolean }[] =
    []
  for (const span of spans) {
    if (span.code) {
      codes.push(span.text)
      parts.push({ text: `{{${codes.length}}}`, style: styleOf(span) })
      continue
    }
    if (reserved.test(span.text)) return null
    const { link } = span
    const [, before, words, after] = /^(\s*)(.*?)(\s*)$/s.exec(span.text)!
    if (before) parts.push({ text: before, style: null, link })
    if (words) parts.push({ text: words, style: styleOf(span) })
    if (after) parts.push({ text: after, style: null, link })
  }

  let text = ""
  let current: InlineStyle = {}
  const open: StyleName[] = []
  parts.forEach((part, i) => {
    let style = part.style
    if (style == null) {
      const next = parts.slice(i + 1).find((p) => p.style)?.style ?? {}
      style = commonStyle(current, next)
      if (!part.link) delete style.link
    }
    text += switchMarks(open, style, notation) + part.text
    current = style
  })
  return {
    text: text + switchMarks(open, {}, notation),
    codes,
    notation,
    hasLinks,
  }
}

const countTokens = (text: string, token: RegExp) => {
  const counts = new Map<string, number>()
  for (const found of text.split(token).filter((_, i) => i % 2 === 1)) {
    const key = found.replace(/\s/g, "").toLowerCase()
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
  const { notation } = markup
  const { token, reserved } = syntaxOf(notation, markup.hasLinks)
  const expected = countTokens(markup.text, token)
  const actual = countTokens(translated, token)
  if (expected.size !== actual.size) return null
  for (const [key, count] of expected) {
    if (actual.get(key) !== count) return null
  }

  const sourceText = markup.text.split(token).filter((_, i) => i % 2 === 0)
  const stray = MARK_CHARS.filter((c) => !sourceText.join("").includes(c))

  const spans: TextSpan[] = []
  const style: InlineStyle = {}
  // Whether there is text since each open mark.
  const filled = { bold: false, italic: false, strike: false, link: false }
  const push = (span: TextSpan) => {
    spans.push(span)
    if (span.text.trim() !== "") {
      for (const name of STYLES) filled[name] = true
    }
  }
  for (const [i, part] of translated.split(token).entries()) {
    if (part === "") continue
    if (i % 2 === 0) {
      // A part of a broken mark, e.g. "~" or "}}".
      if (reserved.test(part)) return null
      if (stray.some((c) => part.includes(c))) return null
      push({ text: part, ...style })
      continue
    }
    const mark = part.toLowerCase()
    const name = STYLES.find((s) => MARKS[notation][s].includes(mark))
    if (name == null) {
      const code = markup.codes[Number(part.replace(/\D/g, "")) - 1]
      push({ text: code, ...style, code: true })
      continue
    }
    const [opening, closing] = MARKS[notation][name]
    if (mark !== (style[name] ? closing : opening)) return null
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
