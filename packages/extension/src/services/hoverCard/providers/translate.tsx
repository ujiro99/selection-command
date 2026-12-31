import { chromeTranslatorBackend } from "../backends/chromeTranslator"
import { translateSiteBackend } from "../backends/translateSite"
import { toTranslatorLanguage } from "../language"
import type { HoverCardProvider } from "../types"
import {
  TRANSLATE_MAX_LENGTH,
  type TranslateInput,
  type TranslateOutput,
  type TranslateSiteOutput,
} from "./translateTypes"
import { headerClass, messageClass } from "@/components/hoverCard/styles"
import { TranslateSiteLink } from "@/components/hoverCard/TranslateSiteLink"
import { TranslatorSetupNotice } from "@/components/hoverCard/TranslatorSetupNotice"
import { TranslatedBlocks } from "@/components/hoverCard/TranslatedBlocks"
import { t } from "@/services/i18n"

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

  match(selectionText, ctx) {
    const text = selectionText.trim()
    if (text.length === 0) return null
    // Long text is matched too: the card says why it is not translated
    // (tooLong) instead of showing nothing.
    return ctx.blocks?.length ? { text, blocks: ctx.blocks } : { text }
  },

  // The site is the last resort, when the Translator API cannot translate.
  backends: [chromeTranslatorBackend, translateSiteBackend],

  cacheKey(input, ctx) {
    // The page language affects source language detection; the kept window
    // shows selections from pages in different languages.
    // The same text may have another structure, e.g. a list or not.
    return `${toTranslatorLanguage(ctx.targetLanguage)}:${ctx.pageLang ?? ""}:${input.text}:${JSON.stringify(input.blocks ?? null)}`
  },

  // The setup asked for may be done before the text is selected again.
  isCacheable: (output) =>
    !isSiteOutput(output) ||
    output.reason == null ||
    output.reason === "tooLong",

  render(output, meta) {
    if (isSiteOutput(output)) {
      const { reason } = output
      // What to set up comes first: the text can be translated here then.
      const setup = reason != null && reason !== "tooLong" ? reason : null
      // The link to the site is a group of its own, apart from the setup.
      const site = (
        <div className="space-y-2">
          <p className={messageClass}>
            {reason === "tooLong"
              ? t("HoverCard_translateSite_tooLong", [
                  TRANSLATE_MAX_LENGTH.toLocaleString(),
                ])
              : t(
                  setup != null
                    ? "HoverCard_translateSite_linkNote"
                    : "HoverCard_translateSite_message",
                )}
          </p>
          <TranslateSiteLink url={output.siteUrl}>
            {t("HoverCard_openGoogleTranslate")}
          </TranslateSiteLink>
        </div>
      )
      if (setup == null) return site
      return (
        <div className="space-y-4">
          <TranslatorSetupNotice setup={setup} />
          {site}
        </div>
      )
    }
    return (
      <div className="select-text">
        <p className={headerClass}>
          {BACKEND_LABELS[meta.backendId]?.() ?? meta.backendId} ·{" "}
          {output.sourceLanguage} → {output.targetLanguage}
        </p>
        <TranslatedBlocks blocks={output.blocks} />
      </div>
    )
  },
}
