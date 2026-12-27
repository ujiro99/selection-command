import { CURRENCY_SYMBOLS, TARGET_CURRENCIES, pickCurrency } from "./currencies"

/**
 * Longest selection searched for an amount. An amount is selected alone or
 * with a few words ("Price: £44.99"); a paragraph is not converted.
 */
export const MONEY_TEXT_MAX_LENGTH = 100

/** An amount of money found in the selection. */
export type Money = {
  amount: number
  /** ISO 4217 code, e.g. "GBP". */
  currency: string
  /** The symbol or code as written, e.g. "£" or "USD". */
  symbol: string
  /**
   * Whether the symbol may mean other currencies, e.g. "$": the currency
   * was picked from the page's language, which the card tells.
   */
  ambiguous: boolean
}

/** Keys in lowercase; see multiplierOf. */
const MULTIPLIERS: Record<string, number> = {
  百: 1e2,
  千: 1e3,
  万: 1e4,
  億: 1e8,
  兆: 1e12,
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mn: 1e6,
  mio: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  mrd: 1e9,
  billion: 1e9,
  t: 1e12,
  tn: 1e12,
  trillion: 1e12,
}

const multiplierOf = (unit: string | undefined): number =>
  unit ? MULTIPLIERS[unit.toLowerCase()] : 1

/**
 * A number with optional grouping (",", ".", "'", or a space before three
 * digits) and decimals, then an optional multiplier ("1.2万", "$5M",
 * "$1.2 million").
 * Space grouping is only taken in the integer part ("1 234,56"), so that a
 * number after a price ("£1.25 500g") is not joined to its decimals.
 * Nor is a weight or a volume a group of digits ("£2 500g").
 * Not preceded by a digit or a separator, so that a match starts at the
 * number's first digit. A period after a letter ends a symbol ("Rs.500").
 */
const NUMBER_RE =
  /(?<![\d,'’]|(?<!\p{L})\.)(\d{1,3}(?:[ ]\d{3}(?!\d|[ ]?(?:g|kg|ml|cl|l|oz|mm|cm)(?!\p{L})))+(?:[.,]\d+)?|\d+(?:[.,'’]\d+)*)(?:[ ]?([百千万億兆]))?(?:(k|K|m|M|B|T)(?![A-Za-z\d])|[ ]?(?:(mn|bn|tn|[Tt]housand|[MmBb]illion|[Tt]rillion|THOUSAND|[MB]ILLION|TRILLION)[sS]?(?!\p{L})|(Mio|Mrd)(?!\p{L})\.?))?/gu

/**
 * Words for thousands and more in other languages ("5 mil", "3 millones",
 * "2 млн"), or a spaced letter ("$5 M"). They are not read, as "billion"
 * differs by language, but the number before one is not the amount.
 */
const UNREAD_SCALE_RE =
  /^ ?(?:mil(?:[hj]|l[ioó]|(?!\p{L}))|bil(?:[hj]|li)|tril[hl]i|ml[dn]|m[rl]d|тыс|млн|млрд|миллион|миллиард|(?<= )[kmb](?![\p{L}\d]))/iu

/**
 * The rest of a range right after its first number ("$10-20") and right
 * before its last one ("10-20 USD"). Dashes only without spaces, as a spaced
 * one separates words too ("iPhone 15 - 999 USD"). Not a discount ("-20%").
 */
const RANGE_AFTER_RE = /^(?:[-‐–—]| ?[~〜] ?)\d[\d.,]*(?![\d.,]*%)/
const RANGE_BEFORE_RE = /\d(?:[-‐–—]| ?[~〜] ?)$/

/** A minus sign attached to the amount: "-$50", "-50 €", not "- $50". */
const MINUS_BEFORE_RE = /(?:^| )[-−](?:[A-Z]{0,3}\p{Sc} ?)?$/u

type Tables = {
  /** ISO codes recognized in uppercase: every code the browser knows. */
  upperCodes: ReadonlySet<string>
  /** ISO codes recognized in lowercase too ("44.99 usd"): the common ones. */
  lowerCodes: ReadonlySet<string>
  /** Symbols, longest first, so that "US$" is found before "$". */
  symbols: readonly string[]
}

/**
 * ISO codes that are not taken as currencies: they are also common words or
 * labels ("TOP 10", "ALL 3", "AMD 7", "CVE 2024"), and their currencies are
 * rarely priced on the web. Their amounts still convert with a symbol.
 */
const WORD_LIKE_CODES: ReadonlySet<string> = new Set([
  "ALL", // Albanian lek
  "AMD", // Armenian dram
  "BOB", // Bolivian boliviano
  "CUP", // Cuban peso
  "CVE", // Cape Verdean escudo
  "MOP", // Macanese pataca
  "SOS", // Somali shilling
  "TOP", // Tongan paʻanga
])

/**
 * Codes that are English words in lowercase ("1 pen", "2 cop", "3 mad"):
 * they are only taken as currencies in uppercase.
 */
const LOWERCASE_WORD_CODES: ReadonlySet<string> = new Set([
  "cad",
  "cop",
  "mad",
  "pen",
  "rub",
  "try",
])

// Built on the first parse, not when the content script loads on a page.
let tables: Tables | null = null
const getTables = (): Tables =>
  (tables ??= {
    upperCodes: new Set(
      (typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("currency")
        : TARGET_CURRENCIES
      ).filter((code) => !WORD_LIKE_CODES.has(code)),
    ),
    lowerCodes: new Set(
      TARGET_CURRENCIES.map((c) => c.toLowerCase()).filter(
        (c) => !LOWERCASE_WORD_CODES.has(c),
      ),
    ),
    symbols: Object.keys(CURRENCY_SYMBOLS).sort((a, b) => b.length - a.length),
  })

const isLetter = (ch: string | undefined): boolean =>
  ch != null && /\p{L}/u.test(ch)

/**
 * Whether a symbol is made of letters, so it needs a word boundary before
 * the number ("Hours 10" is not "Rs", "单元 10" is not "元").
 */
const isWordSymbol = (symbol: string): boolean => /^\p{L}/u.test(symbol)

/**
 * Whether a symbol needs a word boundary after the number: only Latin ones
 * ("kr", "zł"). CJK ones ("円", "元", "원") are written right before other
 * letters, as in "1,000円です".
 */
const isLatinWordSymbol = (symbol: string): boolean =>
  /^\p{Script=Latin}/u.test(symbol)

type CurrencyToken = {
  symbol: string
  candidates: readonly string[]
}

/**
 * @param allowLower - Whether a lowercase code counts. Only after the number
 *   ("44.99 usd"): before it, words such as "try 3" or "cop 5" are not money.
 */
const codeToken = (word: string, allowLower: boolean): CurrencyToken | null => {
  const { upperCodes, lowerCodes } = getTables()
  if (upperCodes.has(word)) return { symbol: word, candidates: [word] }
  if (allowLower && lowerCodes.has(word)) {
    return { symbol: word, candidates: [word.toUpperCase()] }
  }
  return null
}

/**
 * The currency of an ambiguous symbol whose code or region is written apart
 * from it: "CAD $10", "US $10", "10 $ CA".
 */
function qualifiedToken(
  symbol: string,
  qualifier: string | undefined,
): CurrencyToken | null {
  const candidates = CURRENCY_SYMBOLS[symbol]
  if (qualifier == null || candidates.length === 1) return null
  if (candidates.includes(qualifier)) {
    return { symbol: qualifier, candidates: [qualifier] }
  }
  const joined = qualifier + symbol
  return Object.hasOwn(CURRENCY_SYMBOLS, joined)
    ? { symbol: joined, candidates: CURRENCY_SYMBOLS[joined] }
    : null
}

/** The currency written right before the position, if any. */
function tokenBefore(text: string, end: number): CurrencyToken | null {
  // One space is allowed between the currency and the number.
  const spaced = text[end - 1] === " "
  const head = text.slice(0, spaced ? end - 1 : end)
  // Before a space and attached to an earlier price, it is the currency of
  // that one: "12,99 € 2 Stück", but not "Item 3 € 20".
  const isOfPreviousNumber = (length: number) =>
    spaced && /(?:\d|[.,]\d{2} )$/.test(head.slice(0, -length))
  const code = /(?<!\p{L})(\p{L}{3})$/u.exec(head)
  if (code) {
    const token = codeToken(code[1], false)
    if (token) return isOfPreviousNumber(code[1].length) ? null : token
  }
  for (const symbol of getTables().symbols) {
    if (!head.endsWith(symbol)) continue
    if (isWordSymbol(symbol) && isLetter(head[head.length - symbol.length - 1]))
      continue
    if (isOfPreviousNumber(symbol.length)) return null
    const qualifier = /(?<!\p{L})([A-Z]{2,3}) ?$/u.exec(
      head.slice(0, -symbol.length),
    )?.[1]
    return (
      qualifiedToken(symbol, qualifier) ?? {
        symbol,
        candidates: CURRENCY_SYMBOLS[symbol],
      }
    )
  }
  return null
}

/** The currency written right after the position, if any. */
function tokenAfter(text: string, start: number): CurrencyToken | null {
  const spaced = text[start] === " "
  const tail = text.slice(spaced ? start + 1 : start)
  // After a space and right before another number, it is the currency of that
  // one: "iPhone 15 $999".
  const isOfNextNumber = (length: number) =>
    spaced && /^\d/.test(tail.slice(length))
  const code = /^(\p{L}{3})(?!\p{L})/u.exec(tail)
  if (code) {
    const token = codeToken(code[1], true)
    if (token) return isOfNextNumber(code[1].length) ? null : token
  }
  for (const symbol of getTables().symbols) {
    if (!tail.startsWith(symbol)) continue
    if (isLatinWordSymbol(symbol) && isLetter(tail[symbol.length])) continue
    if (isOfNextNumber(symbol.length)) return null
    const qualifier = /^ ?([A-Z]{2,3})(?!\p{L})/u.exec(
      tail.slice(symbol.length),
    )?.[1]
    const qualified = qualifiedToken(symbol, qualifier)
    if (qualified) return qualified
    return { symbol, candidates: CURRENCY_SYMBOLS[symbol] }
  }
  return null
}

/**
 * Currencies with three decimals, whose prices are written with all of them:
 * "KWD 3.250" is 3.25, not 3250.
 */
const THREE_DECIMAL_CURRENCIES: ReadonlySet<string> = new Set([
  "BHD",
  "JOD",
  "KWD",
  "LYD",
  "OMR",
  "TND",
])

/**
 * Parse a number written with grouping and decimal separators of any
 * locale: "1,234.56", "1.234,56", "1 234,56", "1'234.50", "44,99".
 * One separator followed by three digits is taken as grouping ("1,000"),
 * except after a zero ("0.125") and after a dot in a currency with three
 * decimals.
 */
export function parseNumber(written: string, currency = ""): number | null {
  const s = written.replace(/[ '’]/g, "")
  const lastDot = s.lastIndexOf(".")
  const lastComma = s.lastIndexOf(",")
  let normalized: string
  if (lastDot >= 0 && lastComma >= 0) {
    // Both: the one that comes last is the decimal separator.
    const decimal = lastDot > lastComma ? "." : ","
    const group = decimal === "." ? "," : "."
    const parts = s.split(decimal)
    if (parts.length > 2) return null
    const [int, frac] = parts
    normalized = `${int.split(group).join("")}.${frac}`
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ","
    const parts = s.split(sep)
    const [int, frac] = parts
    const isDecimal = sep === "." && THREE_DECIMAL_CURRENCIES.has(currency)
    const isGrouping =
      parts.length > 2 ||
      (frac.length === 3 && int !== "0" && int.length <= 3 && !isDecimal)
    normalized = isGrouping ? parts.join("") : `${int}.${frac}`
  } else {
    normalized = s
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  return Number.isFinite(value) ? value : null
}

/**
 * Find the amount of money in the selection, e.g. "£44.99", "44,99 €",
 * "USD 10", "1,000円" or "1.2万円".
 * Returns null unless the selection has exactly one amount with a currency:
 * a number alone is not money, and a list of prices has no single answer.
 * @param pageLang - Language of the page, which tells what "$" or "¥" means.
 */
export function parseMoney(
  selectionText: string,
  pageLang?: string,
): Money | null {
  // The menu checks and labels the same selection: parse it once.
  if (
    lastParse &&
    lastParse.text === selectionText &&
    lastParse.pageLang === pageLang
  ) {
    return lastParse.money
  }
  const money = parse(selectionText, pageLang)
  lastParse = { text: selectionText, pageLang, money }
  return money
}

let lastParse: {
  text: string
  pageLang?: string
  money: Money | null
} | null = null

/** Language of this page, which tells what "$" or "¥" means. */
export const documentLanguage = (): string | undefined =>
  typeof document === "undefined"
    ? undefined
    : document.documentElement.lang || undefined

// Digits with optional comma grouping and decimals: "1,200", "1.5".
const DIGITS = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?`

// "千万" is one unit: a small one (百, 千) counts within a large one.
const KANJI_UNIT = "(?:[百千]?[万億兆]|[百千])"

/**
 * A number written with several kanji units, or with digits after one:
 * "1万2000", "1億2,000万", "1億3千万", "3千万". A single unit alone ("1.2万")
 * is left as it is.
 */
const KANJI_NUMBER_RE = new RegExp(
  String.raw`(?<![\d.,])(?:(?:${DIGITS}${KANJI_UNIT}){2,}(?:${DIGITS})?|${DIGITS}${KANJI_UNIT}${DIGITS}|${DIGITS}[百千][万億兆])`,
  "g",
)
const KANJI_PART_RE = new RegExp(`(${DIGITS})([百千])?([万億兆])?`, "g")

/** Write the kanji numbers as plain digits: "1万2000円" becomes "12000円". */
function joinKanjiNumbers(text: string): string {
  return text.replace(KANJI_NUMBER_RE, (written) => {
    let total = 0
    // The part since the last large unit, which the next one multiplies:
    // "5千3百万" is 5300 times 万.
    let section = 0
    for (const [, digits, small, large] of written.matchAll(KANJI_PART_RE)) {
      section += Number(digits.replaceAll(",", "")) * multiplierOf(small)
      if (large) {
        total += section * multiplierOf(large)
        section = 0
      }
    }
    total += section
    return Number.isFinite(total)
      ? String(Math.round(total * 100) / 100)
      : written
  })
}

function parse(selectionText: string, pageLang?: string): Money | null {
  // NFKC turns full-width digits and symbols ("１，０００円", "￥") and
  // no-break spaces into their plain forms.
  const normalized = selectionText.normalize("NFKC").trim()
  if (normalized.length === 0 || normalized.length > MONEY_TEXT_MAX_LENGTH)
    return null
  const text = joinKanjiNumbers(normalized)

  const found: Money[] = []
  for (const m of text.matchAll(NUMBER_RE)) {
    const start = m.index ?? 0
    const end = start + m[0].length
    const before = tokenBefore(text, start)
    const after = tokenAfter(text, end)
    // "$10 USD": the unambiguous one wins; "€10 USD" names no currency.
    let token = before ?? after
    if (before && after) {
      const common = before.candidates.filter((c) =>
        after.candidates.includes(c),
      )
      if (common.length === 0) continue
      const { symbol } =
        after.candidates.length <= before.candidates.length ? after : before
      token = { symbol, candidates: common }
    }
    if (token == null) continue

    // Neither a range nor a number with a scale not read here is one amount.
    if (
      RANGE_AFTER_RE.test(text.slice(end)) ||
      RANGE_BEFORE_RE.test(text.slice(0, start)) ||
      UNREAD_SCALE_RE.test(text.slice(end))
    )
      return null

    const currency = pickCurrency(token.candidates, pageLang)
    const value = parseNumber(m[1], currency)
    if (value == null || value <= 0) continue
    const multiplier = multiplierOf(m[2]) * multiplierOf(m[3] ?? m[4] ?? m[5])
    const sign = MINUS_BEFORE_RE.test(text.slice(0, start)) ? -1 : 1
    found.push({
      amount: sign * value * multiplier,
      currency,
      symbol: token.symbol,
      ambiguous: token.candidates.length > 1,
    })
  }
  return found.length === 1 ? found[0] : null
}
