import { CURRENCY_NATIVE_LOCALES, type TargetCurrency } from "./currencies"

/** Format an amount with its currency in the locale, e.g. "£44.99", "¥8,712". */
export function formatMoney(
  amount: number,
  currency: string,
  locale: string,
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    }).format(amount)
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
      style: "currency",
      currency,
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
