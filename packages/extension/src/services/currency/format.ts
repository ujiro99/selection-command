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
