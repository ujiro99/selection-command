import { chromeTranslatorBackend } from "../backends/chromeTranslator"
import { toTranslatorLanguage } from "../language"
import type { HoverCardProvider } from "../types"
import type { TranslateInput, TranslateOutput } from "./translateTypes"
import { headerClass } from "@/components/hoverCard/styles"
import { t } from "@/services/i18n"

// Same limit as SelectON's live translation; longer text is slow to translate.
export const TRANSLATE_MAX_LENGTH = 500

// Labels are looked up at render time, when the messages are available.
const BACKEND_LABELS: Record<string, () => string> = {
  chromeTranslator: () => t("HoverCard_source_chromeTranslator"),
}

export const translateProvider: HoverCardProvider<
  TranslateInput,
  TranslateOutput
> = {
  id: "translate",
  trigger: "hover",

  match(selectionText) {
    const text = selectionText.trim()
    if (text.length === 0 || text.length > TRANSLATE_MAX_LENGTH) return null
    return { text }
  },

  // TODO: Add the "open translation site" backend.
  backends: [chromeTranslatorBackend],

  cacheKey(input, ctx) {
    // The page language affects source language detection; the kept window
    // shows selections from pages in different languages.
    return `${toTranslatorLanguage(ctx.targetLanguage)}:${ctx.pageLang ?? ""}:${input.text}`
  },

  render(output, meta) {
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
