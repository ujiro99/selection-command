/*
 * Helpers to load only the parts of a large web font (CJK, emoji) that a
 * video uses.
 *
 * Google Fonts splits such fonts into chunks ("[0]" ... "[119]"), each
 * covering a set of code points. Loading every chunk takes many requests,
 * so we pick the chunks that contain the characters of the text.
 */

type CodePointRange = [from: number, to: number]

/** Parse a CSS unicode-range value, e.g. "U+20, U+3041-307f". */
export function parseUnicodeRange(value: string): CodePointRange[] {
  return value
    .split(",")
    .map((part) => part.trim().replace(/^U\+/i, ""))
    .filter((part) => part.length > 0)
    .map((part) => {
      const [from, to = from] = part.split("-")
      return [parseInt(from, 16), parseInt(to, 16)]
    })
}

/**
 * Code points below this are covered by the Latin UI font (DM Sans), so they
 * never pull in a CJK chunk. U+2E80 is the start of the CJK blocks.
 */
export const CJK_START = 0x2e80

/**
 * Same as CJK_START for the emoji font. Emoji below U+2000 (digits, ©, ®)
 * are drawn by DM Sans.
 */
export const EMOJI_START = 0x2000

/**
 * Only combine with the character before them, and are in most emoji
 * chunks: matching them would load chunks the text doesn't need.
 */
const JOINERS = new Set([0x200d /* ZWJ */, 0xfe0f /* VS16 */])

/**
 * Names of the chunk subsets ("[n]") that contain at least one character
 * of `text` from `start` on (CJK by default), in the order of
 * `unicodeRanges`.
 */
export function subsetsForText(
  unicodeRanges: Record<string, string>,
  text: string,
  start = CJK_START,
): string[] {
  const codePoints = new Set<number>()
  for (const char of text) {
    const cp = char.codePointAt(0) as number
    if (cp >= start && !JOINERS.has(cp)) codePoints.add(cp)
  }
  if (codePoints.size === 0) return []

  return Object.entries(unicodeRanges)
    .filter(([subset]) => /^\[\d+\]$/.test(subset))
    .filter(([, value]) => {
      const ranges = parseUnicodeRange(value)
      for (const cp of codePoints) {
        if (ranges.some(([from, to]) => cp >= from && cp <= to)) return true
      }
      return false
    })
    .map(([subset]) => subset)
}
