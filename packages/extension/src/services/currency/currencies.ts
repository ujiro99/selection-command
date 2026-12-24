import { getUILanguage } from "@/services/i18n"

/**
 * Currencies the currency conversion knows: the ones to convert into, the
 * symbols that name them in text, and the currency of each region.
 */

/**
 * Value of the target currency that follows the browser's UI language,
 * e.g. JPY for "ja" and EUR for "de".
 */
export const CURRENCY_SYSTEM = "system"

/**
 * Currencies to convert into, offered in the command's settings.
 * All of them are in the exchange rate tables of both sources (see rates.ts).
 * Parsed amounts are not limited to these: any ISO code in the rate table
 * converts.
 */
export const TARGET_CURRENCIES = [
  "AED",
  "ARS",
  "AUD",
  "BDT",
  "BRL",
  "CAD",
  "CHF",
  "CLP",
  "CNY",
  "COP",
  "CZK",
  "DKK",
  "EGP",
  "EUR",
  "GBP",
  "HKD",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "ISK",
  "JPY",
  "KES",
  "KRW",
  "KWD",
  "LKR",
  "MAD",
  "MXN",
  "MYR",
  "NGN",
  "NOK",
  "NPR",
  "NZD",
  "PEN",
  "PHP",
  "PKR",
  "PLN",
  "QAR",
  "RON",
  "RUB",
  "SAR",
  "SEK",
  "SGD",
  "THB",
  "TRY",
  "TWD",
  "UAH",
  "USD",
  "VND",
  "ZAR",
] as const

export type TargetCurrency = (typeof TARGET_CURRENCIES)[number]

/**
 * Locale whose language names each target currency natively in the settings.
 * Where several languages are used, the most widely spoken one; "Euro" is
 * written so in most of its languages.
 */
export const CURRENCY_NATIVE_LOCALES: Record<TargetCurrency, string> = {
  AED: "ar-AE",
  ARS: "es-AR",
  AUD: "en-AU",
  BDT: "bn-BD",
  BRL: "pt-BR",
  CAD: "en-CA",
  CHF: "de-CH",
  CLP: "es-CL",
  CNY: "zh-CN",
  COP: "es-CO",
  CZK: "cs",
  DKK: "da",
  EGP: "ar-EG",
  EUR: "de",
  GBP: "en-GB",
  HKD: "zh-HK",
  HUF: "hu",
  IDR: "id",
  ILS: "he",
  INR: "hi",
  ISK: "is",
  JPY: "ja",
  KES: "sw-KE",
  KRW: "ko",
  KWD: "ar-KW",
  LKR: "si",
  MAD: "ar-MA",
  MXN: "es-MX",
  MYR: "ms",
  NGN: "en-NG",
  NOK: "nb",
  NPR: "ne",
  NZD: "en-NZ",
  PEN: "es-PE",
  PHP: "fil",
  PKR: "ur",
  PLN: "pl",
  QAR: "ar-QA",
  RON: "ro",
  RUB: "ru",
  SAR: "ar-SA",
  SEK: "sv",
  SGD: "en-SG",
  THB: "th",
  TRY: "tr",
  TWD: "zh-TW",
  UAH: "uk",
  USD: "en-US",
  VND: "vi",
  ZAR: "en-ZA",
}

const EURO_REGIONS = [
  "AD",
  "AT",
  "BE",
  "BG",
  "CY",
  "DE",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MC",
  "ME",
  "MT",
  "NL",
  "PT",
  "SI",
  "SK",
  "SM",
  "VA",
  "XK",
]

/** Currency of each region (ISO 3166-1 alpha-2), for the regions above. */
const REGION_CURRENCIES: Record<string, string> = {
  ...Object.fromEntries(EURO_REGIONS.map((r) => [r, "EUR"])),
  AE: "AED",
  AR: "ARS",
  AU: "AUD",
  BD: "BDT",
  BR: "BRL",
  CA: "CAD",
  CH: "CHF",
  CL: "CLP",
  CN: "CNY",
  CO: "COP",
  CZ: "CZK",
  DK: "DKK",
  EG: "EGP",
  GB: "GBP",
  HK: "HKD",
  HU: "HUF",
  ID: "IDR",
  IL: "ILS",
  IN: "INR",
  IS: "ISK",
  JP: "JPY",
  KE: "KES",
  KR: "KRW",
  KW: "KWD",
  LI: "CHF",
  LK: "LKR",
  MA: "MAD",
  MX: "MXN",
  MY: "MYR",
  NG: "NGN",
  NO: "NOK",
  NP: "NPR",
  NZ: "NZD",
  PE: "PEN",
  PH: "PHP",
  PK: "PKR",
  PL: "PLN",
  QA: "QAR",
  RO: "RON",
  RU: "RUB",
  SA: "SAR",
  SE: "SEK",
  SG: "SGD",
  TH: "THB",
  TR: "TRY",
  TW: "TWD",
  UA: "UAH",
  US: "USD",
  VN: "VND",
  ZA: "ZAR",
}

/**
 * Region of a language tag. With maximize, an omitted region is filled in
 * ("ja" → "JP"); otherwise only an explicit one counts ("en" → null).
 */
function regionOf(
  languageTag: string | undefined,
  maximize: boolean,
): string | null {
  if (!languageTag) return null
  try {
    const locale = new Intl.Locale(languageTag)
    return (maximize ? locale.maximize() : locale).region ?? null
  } catch {
    return null
  }
}

/** The currency to convert into: the setting, or that of the UI language. */
export function resolveTargetCurrency(
  setting: string | undefined,
  uiLanguage: string = getUILanguage(),
): string {
  if (setting && setting !== CURRENCY_SYSTEM) return setting
  const region = regionOf(uiLanguage, true)
  return (region && REGION_CURRENCIES[region]) || "USD"
}

/**
 * Symbols and words that name a currency in text, with the currencies they
 * may mean. The first one is the default when the page tells nothing.
 * Keys are as they are after NFKC normalization (e.g. "￥" becomes "¥").
 * ISO codes are recognized separately.
 */
export const CURRENCY_SYMBOLS: Record<string, readonly string[]> = {
  $: [
    "USD",
    "CAD",
    "AUD",
    "NZD",
    "MXN",
    "SGD",
    "HKD",
    "TWD",
    // Pesos written with "$", picked only from the page's region.
    "ARS",
    "CLP",
    "COP",
  ],
  US$: ["USD"],
  C$: ["CAD"],
  CA$: ["CAD"],
  A$: ["AUD"],
  AU$: ["AUD"],
  NZ$: ["NZD"],
  HK$: ["HKD"],
  S$: ["SGD"],
  SG$: ["SGD"],
  NT$: ["TWD"],
  MX$: ["MXN"],
  R$: ["BRL"],
  "€": ["EUR"],
  "£": ["GBP"],
  "¥": ["JPY", "CNY"],
  円: ["JPY"],
  "CN¥": ["CNY"],
  元: ["CNY"],
  RMB: ["CNY"],
  "₩": ["KRW"],
  원: ["KRW"],
  "₹": ["INR"],
  "Rs.": ["INR"],
  Rs: ["INR"],
  "₽": ["RUB"],
  "₺": ["TRY"],
  "₫": ["VND"],
  "฿": ["THB"],
  "₱": ["PHP"],
  "₪": ["ILS"],
  "₴": ["UAH"],
  "₦": ["NGN"],
  zł: ["PLN"],
  Kč: ["CZK"],
  Ft: ["HUF"],
  kr: ["SEK", "NOK", "DKK", "ISK"],
  "kr.": ["DKK", "ISK"],
  RM: ["MYR"],
  Rp: ["IDR"],
  lei: ["RON"],
}

/**
 * Languages that pick one of the currencies of a symbol when the page's
 * region does not tell, e.g. "¥" on a Chinese page.
 */
const LANGUAGE_CURRENCIES: Record<string, string> = {
  zh: "CNY",
  ja: "JPY",
  sv: "SEK",
  nb: "NOK",
  nn: "NOK",
  no: "NOK",
  da: "DKK",
  is: "ISK",
}

/**
 * Pick the currency a symbol means on a page: the page's region, then its
 * language, then the symbol's default.
 */
export function pickCurrency(
  candidates: readonly string[],
  pageLang: string | undefined,
): string {
  if (candidates.length === 1) return candidates[0]
  // Only an explicit region counts: "en" alone is not the US.
  const explicitRegion = regionOf(pageLang, false)
  const byRegion = explicitRegion ? REGION_CURRENCIES[explicitRegion] : null
  if (byRegion && candidates.includes(byRegion)) return byRegion
  const language = pageLang?.split(/[-_]/)[0]?.toLowerCase()
  const byLanguage = language ? LANGUAGE_CURRENCIES[language] : null
  if (byLanguage && candidates.includes(byLanguage)) return byLanguage
  return candidates[0]
}
