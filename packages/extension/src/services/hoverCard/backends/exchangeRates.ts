import {
  HoverCardError,
  type HoverCardBackend,
  type HoverCardContext,
} from "../types"
import { loadExchangeRates } from "@/services/currency/exchangeRateStore"
import { convertMoney, type Conversion } from "@/services/currency/conversion"
import { resolveTargetCurrency } from "@/services/currency/currencies"
import type { Money } from "@/services/currency/parser"

/** The currency to convert into, as an ISO 4217 code (e.g. "JPY"). */
export const targetCurrencyOf = (ctx: HoverCardContext): string =>
  resolveTargetCurrency(ctx.targetCurrency)

/**
 * Converts the amount with the stored rate table, which the service worker
 * fetches once a day. The amount itself is never sent.
 */
export const exchangeRatesBackend: HoverCardBackend<Money, Conversion> = {
  id: "exchangeRates",

  async isAvailable() {
    return true
  },

  async run(input, { signal, ctx }) {
    const to = targetCurrencyOf(ctx)
    let rates
    try {
      rates = await loadExchangeRates()
    } catch (e) {
      throw new HoverCardError("unavailable", String(e), { cause: e })
    }
    signal.throwIfAborted()
    const result = convertMoney(input, to, rates)
    if (result === "sameCurrency") throw new HoverCardError("notApplicable")
    if (result === "unsupported") throw new HoverCardError("unsupported")
    return result
  },
}
