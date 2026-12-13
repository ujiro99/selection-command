import { HoverCardError, type HoverCardBackend } from "../types"
import { loadExchangeRates } from "@/services/currency/exchangeRateStore"
import { convertMoney, type Conversion } from "@/services/currency/conversion"
import { resolveTargetCurrency } from "@/services/currency/currencies"
import type { Money } from "@/services/currency/parser"
import { getUILanguage } from "@/services/i18n"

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
    const to =
      ctx.targetCurrency ?? resolveTargetCurrency(undefined, getUILanguage())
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
