import { ExternalLink } from "lucide-react"
import type { Conversion } from "@/services/currency/conversion"
import {
  currencyName,
  formatMoney,
  formatRate,
} from "@/services/currency/format"
import { EXCHANGE_RATE_SOURCE_URLS } from "@/services/currency/rates"
import { headerClass, linkClass, subtleTextClass } from "./styles"
import { getUILanguage, t } from "@/services/i18n"

// Names of the rate sources, which are not translated.
const SOURCE_NAMES: Record<Conversion["source"], string> = {
  exchangeApi: "fawazahmed0/exchange-api",
  frankfurter: "Frankfurter",
}

/** The conversion of the selected amount into the target currency. */
export function CurrencyResult({ conversion }: { conversion: Conversion }) {
  const locale = getUILanguage()
  const { from, to } = conversion
  return (
    <div className="space-y-1.5 select-text">
      <p className={headerClass}>
        {t("HoverCard_currency_header", [conversion.date])}
      </p>
      <p className={subtleTextClass}>
        {formatMoney(from.amount, from.currency, locale)}
      </p>
      <p className="text-xl font-semibold">
        ≈ {formatMoney(conversion.converted, to, locale)}
      </p>
      <p className={`${subtleTextClass} text-xs`}>
        1 {from.currency} = {formatRate(conversion.rate, locale)} {to}
      </p>
      {from.ambiguous && (
        <p className={`${subtleTextClass} text-xs`}>
          {t("HoverCard_currency_assumed", [
            from.symbol,
            `${currencyName(from.currency, locale)} (${from.currency})`,
          ])}
        </p>
      )}
      <p className="pt-1 text-xs">
        <a
          className={linkClass}
          href={EXCHANGE_RATE_SOURCE_URLS[conversion.source]}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("HoverCard_currency_source", [SOURCE_NAMES[conversion.source]])}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </p>
    </div>
  )
}
