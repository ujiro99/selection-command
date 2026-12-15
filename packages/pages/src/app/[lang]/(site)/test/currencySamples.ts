/**
 * Amounts of money for checking the extension's currency conversion by
 * hand. Keep in step with packages/extension/src/services/currency.
 * The 50 currencies below are the ones to convert into; an amount may be in
 * any currency of the rate table.
 */

/** A currency that can be converted into, with ways to write its amounts. */
export type SupportedCurrencySample = {
  code: string
  /** Written with a symbol; none when the currency has no symbol of its own. */
  withSymbol: string[]
  /** Written with the ISO code. */
  withCode: string
}

/** Every currency offered as a target in the command's settings. */
export const SUPPORTED_CURRENCY_SAMPLES: SupportedCurrencySample[] = [
  { code: "AED", withSymbol: [], withCode: "AED 120" },
  { code: "ARS", withSymbol: [], withCode: "ARS 15.000" },
  { code: "AUD", withSymbol: ["A$49.95", "AU$49.95"], withCode: "49.95 AUD" },
  { code: "BDT", withSymbol: [], withCode: "BDT 1,200" },
  { code: "BRL", withSymbol: ["R$ 99,90"], withCode: "BRL 99,90" },
  { code: "CAD", withSymbol: ["C$20", "CA$20"], withCode: "20 CAD" },
  { code: "CHF", withSymbol: [], withCode: "CHF 1'234.50" },
  { code: "CLP", withSymbol: [], withCode: "CLP 9.990" },
  { code: "CNY", withSymbol: ["CN¥88", "88元", "RMB 88"], withCode: "CNY 88" },
  { code: "COP", withSymbol: [], withCode: "COP 45.000" },
  { code: "CZK", withSymbol: ["199 Kč"], withCode: "CZK 199" },
  { code: "DKK", withSymbol: ["kr. 75"], withCode: "75 DKK" },
  { code: "EGP", withSymbol: [], withCode: "EGP 350" },
  {
    code: "EUR",
    withSymbol: ["€12.50", "12,50 €", "€1.234,50"],
    withCode: "EUR 12.50",
  },
  { code: "GBP", withSymbol: ["£44.99"], withCode: "GBP 44.99" },
  { code: "HKD", withSymbol: ["HK$120"], withCode: "HKD 120" },
  { code: "HUF", withSymbol: ["4 990 Ft"], withCode: "HUF 4990" },
  { code: "IDR", withSymbol: ["Rp 150.000"], withCode: "IDR 150.000" },
  { code: "ILS", withSymbol: ["₪39.90"], withCode: "ILS 39.90" },
  { code: "INR", withSymbol: ["₹1,00,000", "Rs. 499"], withCode: "INR 499" },
  { code: "ISK", withSymbol: [], withCode: "ISK 2.500" },
  {
    code: "JPY",
    withSymbol: ["¥1,000", "1,000円", "1.2万円"],
    withCode: "JPY 1000",
  },
  { code: "KES", withSymbol: [], withCode: "KES 1,500" },
  { code: "KRW", withSymbol: ["₩15,000", "15,000원"], withCode: "KRW 15000" },
  { code: "KWD", withSymbol: [], withCode: "KWD 3.25" },
  { code: "LKR", withSymbol: [], withCode: "LKR 2,500" },
  { code: "MAD", withSymbol: [], withCode: "MAD 99" },
  { code: "MXN", withSymbol: ["MX$350"], withCode: "MXN 350" },
  { code: "MYR", withSymbol: ["RM 29.90"], withCode: "MYR 29.90" },
  { code: "NGN", withSymbol: ["₦5,000"], withCode: "NGN 5,000" },
  { code: "NOK", withSymbol: [], withCode: "NOK 299" },
  { code: "NPR", withSymbol: [], withCode: "NPR 1,000" },
  { code: "NZD", withSymbol: ["NZ$25"], withCode: "NZD 25" },
  { code: "PEN", withSymbol: [], withCode: "PEN 25.90" },
  { code: "PHP", withSymbol: ["₱1,250"], withCode: "PHP 1,250" },
  { code: "PKR", withSymbol: [], withCode: "PKR 2,999" },
  { code: "PLN", withSymbol: ["1 234,56 zł"], withCode: "PLN 1234,56" },
  { code: "QAR", withSymbol: [], withCode: "QAR 75" },
  { code: "RON", withSymbol: ["49,99 lei"], withCode: "RON 49,99" },
  { code: "RUB", withSymbol: ["1 990 ₽"], withCode: "RUB 1990" },
  { code: "SAR", withSymbol: [], withCode: "SAR 120" },
  { code: "SEK", withSymbol: ["100 kr"], withCode: "SEK 100" },
  { code: "SGD", withSymbol: ["S$18.80", "SG$18.80"], withCode: "SGD 18.80" },
  { code: "THB", withSymbol: ["฿350"], withCode: "THB 350" },
  { code: "TRY", withSymbol: ["₺249,90"], withCode: "TRY 249,90" },
  { code: "TWD", withSymbol: ["NT$1,200"], withCode: "TWD 1,200" },
  { code: "UAH", withSymbol: ["₴499"], withCode: "UAH 499" },
  { code: "USD", withSymbol: ["$19.99", "US$19.99"], withCode: "19.99 usd" },
  { code: "VND", withSymbol: ["250.000 ₫"], withCode: "VND 250.000" },
  { code: "ZAR", withSymbol: [], withCode: "ZAR 150" },
]

/** A sample with what the extension is expected to do with it. */
export type CurrencySample = {
  text: string
  /** The currency read from it, or null when no amount is found. */
  currency: string | null
  /** The amount read from it. */
  amount?: number
  note: string
}

/** Ways of writing amounts: separators, multipliers, full-width text. */
export const FORMAT_SAMPLES: CurrencySample[] = [
  {
    text: "1,234.56 USD",
    currency: "USD",
    amount: 1234.56,
    note: "Comma grouping, dot decimal",
  },
  {
    text: "1.234,56 EUR",
    currency: "EUR",
    amount: 1234.56,
    note: "Dot grouping, comma decimal",
  },
  {
    text: "1 234,56 €",
    currency: "EUR",
    amount: 1234.56,
    note: "Space grouping, symbol after",
  },
  {
    text: "CHF 1'234.50",
    currency: "CHF",
    amount: 1234.5,
    note: "Apostrophe grouping",
  },
  {
    text: "₹12,34,567",
    currency: "INR",
    amount: 1234567,
    note: "Indian grouping",
  },
  { text: "$5M", currency: "USD", amount: 5_000_000, note: "Million suffix" },
  { text: "€2.5k", currency: "EUR", amount: 2500, note: "Thousand suffix" },
  { text: "1.2万円", currency: "JPY", amount: 12000, note: "Japanese 万" },
  { text: "5千円", currency: "JPY", amount: 5000, note: "Japanese 千" },
  {
    text: "１，０００円",
    currency: "JPY",
    amount: 1000,
    note: "Full-width digits",
  },
  { text: "￥500", currency: "JPY", amount: 500, note: "Full-width yen sign" },
  { text: "44.99 usd", currency: "USD", amount: 44.99, note: "Lowercase code" },
  {
    text: "$10 CAD",
    currency: "CAD",
    amount: 10,
    note: "The code decides what $ means",
  },
  {
    text: "Price: £44.99 (incl. VAT)",
    currency: "GBP",
    amount: 44.99,
    note: "Amount within words",
  },
]

/**
 * Symbols that mean several currencies. Which one is picked depends on the
 * page's lang attribute, which the buttons above the table change.
 */
export const AMBIGUOUS_SAMPLES: { text: string; note: string }[] = [
  { text: "$10", note: "USD; CAD with en-CA, AUD with en-AU" },
  { text: "¥100", note: "JPY; CNY with zh-CN" },
  { text: "100 kr", note: "SEK; NOK with nb, DKK with da-DK" },
]

/** Page languages to try with the ambiguous symbols. "" removes it. */
export const PAGE_LANGUAGES = [
  "",
  "ja",
  "en-US",
  "en-CA",
  "en-AU",
  "zh-CN",
  "nb",
  "da-DK",
]

/** Selections that are not converted. */
export const UNSUPPORTED_SAMPLES: CurrencySample[] = [
  {
    text: "R 150",
    currency: null,
    note: "South African rand symbol: not recognized (ZAR 150 works)",
  },
  {
    text: "Fr. 50",
    currency: null,
    note: "Swiss franc symbol: not recognized (CHF 50 works)",
  },
  {
    text: "S/ 25.90",
    currency: null,
    note: "Peruvian sol symbol: not recognized (PEN 25.90 works)",
  },
  {
    text: "₸5,000",
    currency: null,
    note: "Kazakh tenge symbol: not recognized. KZT 5,000 converts: an amount can be in any currency of the rate table, not only the 50 targets",
  },
  {
    text: "₲50.000",
    currency: null,
    note: "Paraguayan guaraní symbol: not recognized (PYG 50.000 works)",
  },
  {
    text: "৳1,200",
    currency: null,
    note: "Bangladeshi taka symbol: not recognized (BDT 1,200 works)",
  },
  { text: "₿0.5", currency: null, note: "Bitcoin symbol: not recognized" },
  { text: "0.5 BTC", currency: null, note: "Not an ISO 4217 code" },
  { text: "100 USDT", currency: null, note: "Not an ISO 4217 code" },
  {
    text: "TOP 10",
    currency: null,
    note: "Tongan paʻanga code, skipped as a word",
  },
  {
    text: "ALL 3",
    currency: null,
    note: "Albanian lek code, skipped as a word",
  },
  {
    text: "AMD 7",
    currency: null,
    note: "Armenian dram code, skipped as a brand name",
  },
  {
    text: "CVE 2024",
    currency: null,
    note: "Cape Verdean escudo code, skipped as a label",
  },
  {
    text: "try 3",
    currency: null,
    note: "Lowercase code before the number: a word (TRY 3 works)",
  },
  {
    text: "XSU 100",
    currency: "XSU",
    amount: 100,
    note: "Recognized, but not in the rate table: the card says it is not supported",
  },
  { text: "$10 – $20", currency: null, note: "Two amounts" },
  { text: "£5 and €6", currency: null, note: "Two amounts" },
  { text: "€10 USD", currency: null, note: "The symbol and the code disagree" },
  { text: "44.99", currency: null, note: "No currency" },
  { text: "2026-12-13", currency: null, note: "A date" },
]
