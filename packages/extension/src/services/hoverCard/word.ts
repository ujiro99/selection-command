// Longer selections are phrases rather than dictionary headwords.
export const WORD_MAX_LENGTH = 40

// A word joined by hyphens or apostrophes, e.g. "well-known", "don't".
const JOINED_WORD = /^\p{L}+(?:[-'’]\p{L}+)*$/u
const JOINER = /^[-'’]$/u
const LEADING_TRAILING_PUNCTUATION = /^[\p{P}\s]+|[\p{P}\s]+$/gu
const DIGIT = /\p{Nd}/u

/** Remove surrounding punctuation, e.g. "(word)," -> "word". */
export function normalizeWord(text: string): string {
  return text.replace(LEADING_TRAILING_PUNCTUATION, "")
}

/**
 * Whether the text is a single word, which is looked up in a dictionary
 * instead of being translated.
 * Uses Intl.Segmenter so that languages without spaces (ja, zh, th) work:
 * "翻訳" is one word, "翻訳する" is two.
 * Words joined by hyphens or apostrophes count as one ("well-known").
 */
export function isSingleWord(text: string, lang?: string): boolean {
  const word = normalizeWord(text)
  if (word.length === 0 || word.length > WORD_MAX_LENGTH) return false
  if (DIGIT.test(word)) return false
  if (typeof Intl.Segmenter === "undefined") return JOINED_WORD.test(word)

  let segmenter: Intl.Segmenter
  try {
    segmenter = new Intl.Segmenter(lang, { granularity: "word" })
  } catch {
    // Invalid language tag.
    segmenter = new Intl.Segmenter(undefined, { granularity: "word" })
  }
  let words = 0
  let joiners = 0
  for (const segment of segmenter.segment(word)) {
    if (segment.isWordLike) words++
    else if (JOINER.test(segment.segment)) joiners++
    // Whitespace or other punctuation between words makes it a phrase.
    else return false
  }
  if (words === 1) return true
  return joiners > 0 && JOINED_WORD.test(word)
}
