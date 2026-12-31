import { wiktionaryBackend } from "../backends/wiktionary"
import { wordTranslationBackend } from "../backends/wordTranslation"
import { toTranslatorLanguage, languageName } from "../language"
import { isSingleWord, normalizeWord } from "../word"
import { WIKTIONARY_LICENSE_URL } from "../wiktionaryApi"
import type { HoverCardProvider } from "../types"
import type { DictionaryInput, DictionaryOutput } from "./dictionaryTypes"
import { TranslatorSetupNotice } from "@/components/hoverCard/TranslatorSetupNotice"
import { ExternalLink } from "lucide-react"
import { t } from "@/services/i18n"
import {
  headerClass,
  linkClass,
  messageClass,
  subtleTextClass,
} from "@/components/hoverCard/styles"
import { cn } from "@/lib/utils"

// Labels are looked up at render time, when the messages are available.
const BACKEND_LABELS: Record<string, () => string> = {
  wiktionary: () => "Wiktionary",
  wordTranslation: () => t("HoverCard_source_chromeTranslator"),
}

/**
 * Dictionary lookup for a single word.
 * Not selectable as a command's provider: the translate provider delegates
 * to it when the selection is a single word.
 */
export const dictionaryProvider: HoverCardProvider<
  DictionaryInput,
  DictionaryOutput
> = {
  id: "dictionary",

  match(selectionText, ctx) {
    if (!isSingleWord(selectionText, ctx.pageLang)) return null
    return { word: normalizeWord(selectionText) }
  },

  backends: [wiktionaryBackend, wordTranslationBackend],

  cacheKey(input, ctx) {
    // The page language affects which language's entry is shown.
    return `${toTranslatorLanguage(ctx.targetLanguage)}:${ctx.pageLang ?? ""}:${input.word}`
  },

  // The setup asked for may be done before the word is selected again.
  isCacheable: (output) => output.setup == null,

  render(output, meta) {
    const lang = (code: string) => languageName(code, output.targetLanguage)
    // Senses keep their English original when they were translated.
    const translated = output.entries.some((e) =>
      e.senses.some((s) => s.original != null),
    )
    return (
      <article className="space-y-3 select-text">
        <p className={headerClass}>
          {BACKEND_LABELS[meta.backendId]?.() ?? meta.backendId} ·{" "}
          {lang(output.sourceLanguage)} → {lang(output.targetLanguage)}
        </p>

        {/* Headword: the word, its base form and its translation. */}
        <header className="space-y-0.5">
          <p className="flex flex-wrap items-baseline gap-x-1.5 wrap-anywhere">
            <span className="text-lg leading-tight font-semibold">
              {output.word}
            </span>
            {output.lemma && output.lemma !== output.word && (
              <span className={cn("text-sm", subtleTextClass)}>
                → {output.lemma}
              </span>
            )}
          </p>
          {output.gloss && (
            <p className="text-base font-medium wrap-anywhere">
              {output.gloss}
            </p>
          )}
          {output.formOf && (
            <p className={cn("text-xs", subtleTextClass)}>{output.formOf}</p>
          )}
        </header>

        {output.setup != null && <TranslatorSetupNotice setup={output.setup} />}

        {output.entries.map((entry, i) => (
          <section key={i}>
            <h3 className="bg-muted text-muted-foreground mb-1.5 inline-block rounded-sm px-1.5 py-0.5 text-xs leading-none font-medium">
              {entry.partOfSpeech}
            </h3>
            <ol className="marker:text-muted-foreground list-decimal space-y-2 pl-5 leading-relaxed">
              {entry.senses.map((sense, j) => (
                <li key={j} className="pl-0.5 wrap-anywhere">
                  {sense.text}
                  {sense.original && (
                    <span
                      className={cn(
                        "mt-0.5 block text-xs leading-snug",
                        subtleTextClass,
                      )}
                    >
                      {sense.original}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ))}
        {output.entries.length === 0 && (
          <p className={messageClass}>{t("HoverCard_wordTranslationOnly")}</p>
        )}

        {(translated || output.url) && (
          <footer
            className={cn(
              "space-y-1.5 border-t pt-2.5 text-xs leading-snug",
              subtleTextClass,
            )}
          >
            {translated && (
              <p>
                {t("HoverCard_definitionsTranslated", [
                  lang(output.targetLanguage),
                ])}
              </p>
            )}
            {output.url && (
              // Wiktionary content is CC BY-SA 4.0: credit the source and
              // show the license.
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <a
                  className={linkClass}
                  href={output.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("HoverCard_openWiktionary")}
                  <ExternalLink className="size-3" aria-hidden />
                </a>
                <a
                  className="hover:text-foreground underline-offset-2 hover:underline"
                  href={WIKTIONARY_LICENSE_URL}
                  target="_blank"
                  rel="noopener noreferrer license"
                >
                  CC BY-SA 4.0
                </a>
              </div>
            )}
          </footer>
        )}
      </article>
    )
  },
}
