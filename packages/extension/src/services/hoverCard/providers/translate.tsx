import { chromeTranslatorBackend } from "../backends/chromeTranslator"
import { translateSiteBackend } from "../backends/translateSite"
import { toTranslatorLanguage } from "../language"
import type { HoverCardProvider } from "../types"
import type {
  TranslateInput,
  TranslateOutput,
  TranslateSiteOutput,
} from "./translateTypes"
import { headerClass, messageClass } from "@/components/hoverCard/styles"
import { TranslateSiteLink } from "@/components/hoverCard/TranslateSiteLink"
import { t } from "@/services/i18n"

// Same limit as SelectON's live translation; longer text is slow to translate.
export const TRANSLATE_MAX_LENGTH = 500

// Labels are looked up at render time, when the messages are available.
const BACKEND_LABELS: Record<string, () => string> = {
  chromeTranslator: () => t("HoverCard_source_chromeTranslator"),
}

const isSiteOutput = (
  output: TranslateOutput | TranslateSiteOutput,
): output is TranslateSiteOutput => "siteUrl" in output

export const translateProvider: HoverCardProvider<
  TranslateInput,
  TranslateOutput | TranslateSiteOutput
> = {
  id: "translate",
  trigger: "hover",

  match(selectionText) {
    const text = selectionText.trim()
    if (text.length === 0 || text.length > TRANSLATE_MAX_LENGTH) return null
    return { text }
  },

  // The site is the last resort, when the Translator API cannot translate.
  backends: [chromeTranslatorBackend, translateSiteBackend],

  cacheKey(input, ctx) {
    // The page language affects source language detection; the kept window
    // shows selections from pages in different languages.
    return `${toTranslatorLanguage(ctx.targetLanguage)}:${ctx.pageLang ?? ""}:${input.text}`
  },

  render(output, meta) {
    if (isSiteOutput(output)) {
      return (
        <div className="space-y-2">
          <p className={messageClass}>{t("HoverCard_translateSite_message")}</p>
          <TranslateSiteLink url={output.siteUrl}>
            {t("HoverCard_openGoogleTranslate")}
          </TranslateSiteLink>
        </div>
      )
    }
    return (
      <div className="select-text">
        <p className={headerClass}>
          {BACKEND_LABELS[meta.backendId]?.() ?? meta.backendId} ·{" "}
          {output.sourceLanguage} → {output.targetLanguage}
        </p>
        <p className="whitespace-pre-wrap wrap-anywhere">{output.text}</p>
      </div>
    )
  },
}
