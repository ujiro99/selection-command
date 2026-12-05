import { wiktionaryBackend } from "../backends/wiktionary"
import { wordTranslationBackend } from "../backends/wordTranslation"
import { toTranslatorLanguage } from "../language"
import { isSingleWord, normalizeWord } from "../word"
import type { HoverCardProvider } from "../types"
import type { DictionaryInput, DictionaryOutput } from "./dictionaryTypes"
import { t } from "@/services/i18n"
import {
  headerClass,
  messageClass,
  subtleTextClass,
} from "@/components/hoverCard/styles"
import { cn } from "@/lib/utils"

const BACKEND_LABELS: Record<string, string> = {
  wiktionary: "Wiktionary",
  wordTranslation: "Chrome built-in translator",
}

const languageName = (code: string, displayLanguage: string): string => {
  try {
    return (
      new Intl.DisplayNames([displayLanguage], { type: "language" }).of(code) ??
      code
    )
  } catch {
    return code
  }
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
  trigger: "hover",

  match(selectionText, ctx) {
    if (!isSingleWord(selectionText, ctx.pageLang)) return null
    return { word: normalizeWord(selectionText) }
  },

  backends: [wiktionaryBackend, wordTranslationBackend],

  cacheKey(input, ctx) {
    // The page language affects which language's entry is shown.
    return `${toTranslatorLanguage(ctx.targetLanguage)}:${ctx.pageLang ?? ""}:${input.word}`
  },

  render(output, meta) {
    const lang = (code: string) => languageName(code, output.targetLanguage)
    // Senses keep their English original when they were translated.
    const translated = output.entries.some((e) =>
      e.senses.some((s) => s.original != null),
    )
    return (
      <div className="select-text">
        <p className={headerClass}>
          {BACKEND_LABELS[meta.backendId] ?? meta.backendId} ·{" "}
          {lang(output.sourceLanguage)} → {lang(output.targetLanguage)}
        </p>
        <p className="wrap-anywhere">
          <span className="text-base font-semibold">{output.word}</span>
          {output.lemma && output.lemma !== output.word && (
            <span className={subtleTextClass}> → {output.lemma}</span>
          )}
          {output.gloss && <span className="ml-2">{output.gloss}</span>}
        </p>
        {output.formOf && (
          <p className={cn("text-xs", subtleTextClass)}>{output.formOf}</p>
        )}
        {output.entries.map((entry, i) => (
          <section key={i} className="mt-1.5">
            <p className={cn("text-xs font-semibold", subtleTextClass)}>
              {entry.partOfSpeech}
            </p>
            <ol className="list-decimal pl-[18px]">
              {entry.senses.map((sense, j) => (
                <li key={j} className="wrap-anywhere">
                  {sense.text}
                  {sense.original && (
                    <span className="block text-[11px] text-gray-400 dark:text-gray-500">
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
        {translated && (
          <p className={cn("mt-1.5 text-[11px]", subtleTextClass)}>
            {t("HoverCard_definitionsTranslated", [
              lang(output.targetLanguage),
            ])}
          </p>
        )}
        {output.url && (
          <a
            className="mt-1.5 inline-block text-xs text-blue-600 underline dark:text-blue-400"
            href={output.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("HoverCard_openWiktionary")}
          </a>
        )}
      </div>
    )
  },
}
