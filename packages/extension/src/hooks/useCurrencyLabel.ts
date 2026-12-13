import { useEffect, useState } from "react"
import { isCurrencyCommand } from "@/lib/commandGuards"
import { parseMoney, documentLanguage } from "@/services/currency/parser"
import { resolveTargetCurrency } from "@/services/currency/currencies"
import { convertMoney, isConversion } from "@/services/currency/conversion"
import { formatMoney } from "@/services/currency/format"
import { loadExchangeRates } from "@/services/currency/exchangeRateStore"
import { getUILanguage } from "@/services/i18n"
import type { Command, SelectionCommand } from "@/types"

/**
 * The converted amount to show as the label of a currency command's menu
 * item, e.g. "≈ ¥8,712", so that it is seen without hovering.
 * null for other commands, while the rates load, and when the selection
 * cannot be converted: the item then shows its title.
 */
export function useCurrencyLabel(
  command: Command | SelectionCommand,
  selectionText: string,
  enabled: boolean,
): string | null {
  const isCurrency = isCurrencyCommand(command)
  const targetSetting = isCurrency
    ? command.hoverCardOption.targetCurrency
    : undefined
  const [label, setLabel] = useState<string | null>(null)

  useEffect(() => {
    setLabel(null)
    if (!isCurrency || !enabled) return
    // Parsed already for the enabled check: this reuses the result.
    const money = parseMoney(selectionText, documentLanguage())
    if (money == null) return
    const locale = getUILanguage()
    const to = resolveTargetCurrency(targetSetting, locale)
    let alive = true
    loadExchangeRates()
      .then((rates) => {
        if (!alive) return
        const result = convertMoney(money, to, rates)
        if (!isConversion(result)) return
        setLabel(`≈ ${formatMoney(result.converted, to, locale)}`)
      })
      // The hover card tells why; the item keeps its title.
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [isCurrency, enabled, selectionText, targetSetting])

  return label
}
