import { CURRENCY_NATIVE_LOCALES, type TargetCurrency } from "./currencies"

/**
 * Options to format an amount of the currency. An amount below one unit gets
 * enough decimals for two significant digits, so that a small price, e.g.
 * "$0.002" per use, is not shown as zero.
 */
function moneyFormatOptions(
  amount: number,
  currency: string,
  locale: string,
): Intl.NumberFormatOptions {
  const options = { style: "currency", currency } as const
  const abs = Math.abs(amount)
  if (abs === 0 || abs >= 1) return options
  const usual =
    new Intl.NumberFormat(locale, options).resolvedOptions()
      .maximumFractionDigits ?? 2
  const needed = Math.min(Math.ceil(-Math.log10(abs)) + 1, 20)
  return { ...options, maximumFractionDigits: Math.max(usual, needed) }
}

/** Format an amount with its currency in the locale, e.g. "£44.99", "¥8,712". */
export function formatMoney(
  amount: number,
  currency: string,
  locale: string,
): string {
  try {
    return new Intl.NumberFormat(
      locale,
      moneyFormatOptions(amount, currency, locale),
    ).format(amount)
  } catch {
    // An unknown code or locale: still show the number and the code.
    return `${amount.toLocaleString()} ${currency}`
  }
}

/**
 * The number of an amount alone, to paste elsewhere: with the digits and the
 * decimal separator as formatMoney shows it, without the symbol and the
 * grouping, e.g. "8712" and "44.99".
 */
export function formatPlainAmount(
  amount: number,
  currency: string,
  locale: string,
): string {
  try {
    return new Intl.NumberFormat(locale, {
      ...moneyFormatOptions(amount, currency, locale),
      useGrouping: false,
      numberingSystem: "latn",
    })
      .formatToParts(amount)
      .filter((p) =>
        ["minusSign", "integer", "decimal", "fraction"].includes(p.type),
      )
      .map((p) => p.value)
      .join("")
  } catch {
    return String(amount)
  }
}

/**
 * Format a rate with enough significant digits to be useful for any size,
 * e.g. "193.66" and "0.0052".
 */
export function formatRate(rate: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      maximumSignificantDigits:
        rate >= 1 ? Math.max(5, Math.ceil(Math.log10(rate)) + 2) : 3,
    }).format(rate)
  } catch {
    return String(rate)
  }
}

/** Name of the currency in the locale, e.g. "US Dollar"; the code if none. */
export function currencyName(currency: string, locale: string): string {
  try {
    return (
      new Intl.DisplayNames([locale], { type: "currency" }).of(currency) ??
      currency
    )
  } catch {
    return currency
  }
}

/** Names in the languages Chrome has no data for. */
const NATIVE_NAMES: Partial<Record<TargetCurrency, string>> = {
  ISK: "íslensk króna",
  LKR: "ශ්‍රී ලංකා රුපියල",
  NPR: "नेपाली रूपैयाँ",
}

/** Name of a target currency in its own language, e.g. "대한민국 원". */
export const nativeCurrencyName = (currency: TargetCurrency): string =>
  NATIVE_NAMES[currency] ??
  currencyName(currency, CURRENCY_NATIVE_LOCALES[currency])
