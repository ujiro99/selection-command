import { exchangeRatesBackend } from "../backends/exchangeRates"
import type { HoverCardProvider } from "../types"
import { parseMoney, type Money } from "@/services/currency/parser"
import type { Conversion } from "@/services/currency/conversion"
import { resolveTargetCurrency } from "@/services/currency/currencies"
import { CurrencyResult } from "@/components/hoverCard/CurrencyResult"
import { getUILanguage } from "@/services/i18n"

const targetOf = (targetCurrency: string | undefined) =>
  targetCurrency ?? resolveTargetCurrency(undefined, getUILanguage())

export const currencyProvider: HoverCardProvider<Money, Conversion> = {
  id: "currency",

  match(selectionText, ctx) {
    return parseMoney(selectionText, ctx.pageLang)
  },

  backends: [exchangeRatesBackend],

  cacheKey(input, ctx) {
    // The rates change daily; the cache lasts for the page only.
    return `${targetOf(ctx.targetCurrency)}:${input.currency}:${input.amount}`
  },

  render(output) {
    return <CurrencyResult conversion={output} />
  },
}
