import { exchangeRatesBackend } from "../backends/exchangeRates"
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

  cacheKey() {
    // Not cached: the page keeps the rate table, so converting again is
    // instant, and a kept window, which lives for days, would go on showing
    // an older rate than the menu.
    return null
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
