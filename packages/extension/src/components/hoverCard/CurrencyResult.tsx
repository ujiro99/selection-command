import { ExternalLink } from "lucide-react"
import type { Conversion } from "@/services/currency/conversion"
import {
  currencyName,
  formatMoney,
  formatPlainAmount,
  formatRate,
} from "@/services/currency/format"
import { EXCHANGE_RATE_SOURCES } from "@/services/currency/rates"
import { CopyAmountButton } from "./CopyAmountButton"
import { linkClass, subtleTextClass } from "./styles"
import { getUILanguage, t } from "@/services/i18n"

/**
 * The conversion of the selected amount into the target currency, in three
 * parts: the selected amount and how it was read, the result, and the rate.
 */
export function CurrencyResult({ conversion }: { conversion: Conversion }) {
  const locale = getUILanguage()
  const { from, to, converted } = conversion
  const source = EXCHANGE_RATE_SOURCES[conversion.source]
  const fromName = `${currencyName(from.currency, locale)} (${from.currency})`
  const plainAmount = formatPlainAmount(converted, to, locale)
  return (
    <div className="space-y-2 select-text">
      <div>
        <p className="font-medium">
          {formatMoney(from.amount, from.currency, locale)}
        </p>
        <p className={`${subtleTextClass} text-xs`}>
          {from.ambiguous
            ? t("HoverCard_currency_assumed", [from.symbol, fromName])
            : fromName}
        </p>
      </div>

      <div className="flex items-center gap-1">
        <p className="min-w-0 text-xl font-semibold break-words">
          ≈ {formatMoney(converted, to, locale)}
        </p>
        {/* Another amount starts without the "copied" state. */}
        <CopyAmountButton key={`${to}:${plainAmount}`} text={plainAmount} />
      </div>

      <div
        className={`${subtleTextClass} border-border space-y-0.5 border-t pt-2 text-xs`}
      >
        <p>
          1 {from.currency} = {formatRate(conversion.rate, locale)} {to}
        </p>
        <p>{t("HoverCard_currency_header", [conversion.date])}</p>
        <p>
          <a
            className={linkClass}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("HoverCard_currency_source", [source.name])}
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </p>
      </div>
    </div>
  )
}
