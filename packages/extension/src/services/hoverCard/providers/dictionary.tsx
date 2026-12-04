import { wiktionaryBackend } from "../backends/wiktionary"
import { wordTranslationBackend } from "../backends/wordTranslation"
import { toTranslatorLanguage } from "../language"
import { isSingleWord, normalizeWord } from "../word"
import type { HoverCardProvider } from "../types"
import type { DictionaryInput, DictionaryOutput } from "./dictionaryTypes"
import { t } from "@/services/i18n"
import css from "@/components/hoverCard/HoverCard.module.css"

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
    return `${toTranslatorLanguage(ctx.uiLanguage)}:${ctx.pageLang ?? ""}:${input.word}`
  },

  render(output, meta) {
    const lang = (code: string) => languageName(code, output.targetLanguage)
    return (
      <div className={css.dictionary}>
        <p className={css.header}>
          {BACKEND_LABELS[meta.backendId] ?? meta.backendId} ·{" "}
          {lang(output.sourceLanguage)} → {lang(output.targetLanguage)}
        </p>
        <p className={css.headword}>
          <span className={css.word}>{output.word}</span>
          {output.lemma && output.lemma !== output.word && (
            <span className={css.lemma}> → {output.lemma}</span>
          )}
          {output.gloss && <span className={css.gloss}>{output.gloss}</span>}
        </p>
        {output.formOf && <p className={css.formOf}>{output.formOf}</p>}
        {output.entries.map((entry, i) => (
          <section key={i} className={css.entry}>
            <p className={css.partOfSpeech}>{entry.partOfSpeech}</p>
            <ol className={css.senses}>
              {entry.senses.map((sense, j) => (
                <li key={j}>
                  {sense.text}
                  {sense.original && (
                    <span className={css.original}>{sense.original}</span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ))}
        {output.entries.length === 0 && (
          <p className={css.message}>{t("HoverCard_wordTranslationOnly")}</p>
        )}
        {output.url && (
          <a
            className={css.sourceLink}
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
