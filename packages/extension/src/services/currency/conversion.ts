import type { Money } from "./parser"
import {
  convertAmount,
  rateDate,
  type ExchangeRates,
  type ExchangeRateSource,
} from "./rates"

/** An amount converted into the target currency. */
export type Conversion = {
  from: Money
  /** ISO code of the target currency. */
  to: string
  converted: number
  /** Units of the target currency per unit of the source currency. */
  rate: number
  /** Date of the rate, e.g. "2026-12-11". */
  date: string
  source: ExchangeRateSource
}

/**
 * Why an amount was not converted.
 * - sameCurrency: it is already in the target currency.
 * - unsupported: either currency is not in the rate table.
 */
export type ConversionFailure = "sameCurrency" | "unsupported"

export function convertMoney(
  money: Money,
  to: string,
  rates: ExchangeRates,
): Conversion | ConversionFailure {
  if (money.currency === to) return "sameCurrency"
  const rate = convertAmount(rates, 1, money.currency, to)
  if (rate == null) return "unsupported"
  return {
    from: money,
    to,
    converted: money.amount * rate,
    rate,
    date: rateDate(rates, money.currency, to),
    source: rates.source,
  }
}

export const isConversion = (
  v: Conversion | ConversionFailure,
): v is Conversion => typeof v === "object"
