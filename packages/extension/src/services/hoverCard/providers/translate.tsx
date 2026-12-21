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
import { TranslatedBlocks } from "@/components/hoverCard/TranslatedBlocks"
import { t } from "@/services/i18n"
import { styleKey, type TextBlock } from "../textBlocks"

// Labels are looked up at render time, when the messages are available.
const BACKEND_LABELS: Record<string, () => string> = {
  chromeTranslator: () => t("HoverCard_source_chromeTranslator"),
}

/** The inline styles of a block and the lengths of the text in them. */
const spansKey = ({ spans }: TextBlock) =>
  spans?.map((s) => `${styleKey(s)}${s.text.length}`).join("+") ?? ""

/** The structure of the blocks: their kinds, markers, lengths and styles. */
const blocksKey = (blocks: TextBlock[]) =>
  blocks
    .map(
      (b) =>
        `${b.kind[0]}${b.level ?? ""}${b.depth ?? ""}${b.marker ?? ""}/${b.text.length}/${spansKey(b)}`,
    )
    .join(",")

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
    return `${toTranslatorLanguage(ctx.targetLanguage)}:${ctx.pageLang ?? ""}:${input.text}:${input.blocks ? blocksKey(input.blocks) : ""}`
  },

  render(output, meta) {
    if (isSiteOutput(output)) {
      return (
        <div className="space-y-2">
          <p className={messageClass}>
            {output.reason === "tooLong"
              ? t("HoverCard_translateSite_tooLong", [
                  TRANSLATE_MAX_LENGTH.toLocaleString(),
                ])
              : t("HoverCard_translateSite_message")}
          </p>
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
        <TranslatedBlocks blocks={output.blocks} />
      </div>
    )
  },
}
