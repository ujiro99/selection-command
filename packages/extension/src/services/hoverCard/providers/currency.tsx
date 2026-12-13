import {
  exchangeRatesBackend,
  targetCurrencyOf,
} from "../backends/exchangeRates"
import type { HoverCardProvider } from "../types"
import { parseMoney, type Money } from "@/services/currency/parser"
import type { Conversion } from "@/services/currency/conversion"
import { CurrencyResult } from "@/components/hoverCard/CurrencyResult"

export const currencyProvider: HoverCardProvider<Money, Conversion> = {
  id: "currency",

  match(selectionText, ctx) {
    return parseMoney(selectionText, ctx.pageLang)
  },

  backends: [exchangeRatesBackend],

  cacheKey(input, ctx) {
    // The rates change daily; the cache lasts for the page only.
    return `${targetCurrencyOf(ctx)}:${input.currency}:${input.amount}`
  },

  render(output) {
    return <CurrencyResult conversion={output} />
  },

  messages: {
    loading: "HoverCard_currency_loading",
    empty: "HoverCard_currency_empty",
    errors: {
      unavailable: "HoverCard_currency_unavailable",
      unsupported: "HoverCard_currency_unsupported",
      notApplicable: "HoverCard_currency_notApplicable",
      failed: "HoverCard_currency_failed",
    },
  },
}
