import { HoverCardError, type HoverCardBackend } from "../types"
import { detectLanguageCandidates, toTranslatorLanguage } from "../language"
import { logHoverCard } from "../log"
import { parseEntries, selectLanguage } from "../wiktionary"
import {
  wiktionaryPageUrl,
  type FetchWiktionaryProps,
  type FetchWiktionaryResult,
  type WiktionaryResponse,
} from "../wiktionaryApi"
import { translateTexts } from "./chromeTranslator"
import { translatorSetupNeeded } from "../translatorSetup"
import type {
  DictionaryEntry,
  DictionaryInput,
  DictionaryOutput,
} from "../providers/dictionaryTypes"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"

// Wiktionary definitions are written in English.
const DEFINITION_LANGUAGE = "en"

async function lookup(word: string): Promise<WiktionaryResponse | null> {
  const res = await Ipc.send<FetchWiktionaryProps, FetchWiktionaryResult>(
    ServiceWorkerCommand.fetchWiktionaryDefinition,
    { word },
  )
  if (res.status === "found") return res.data
  if (res.status === "notFound") return null
  throw new HoverCardError("failed", `Wiktionary: ${res.message}`)
}

type LookupResult = {
  response: WiktionaryResponse
  /** Key of the entries to show, or null if none is in the languages. */
  language: string | null
}

/**
 * Look up the word, and its lowercase form for a capitalized word.
 * The lowercase form is also tried when the capitalized page has no entry
 * in the languages, e.g. "Gift" at the start of an English sentence,
 * whose page has only a German entry.
 */
async function lookupWord(
  word: string,
  languages: string[],
): Promise<LookupResult | null> {
  const found = await lookup(word)
  const result = found
    ? { response: found, language: selectLanguage(found, languages) }
    : null
  if (result?.language) return result

  const lower = word.toLowerCase()
  if (lower === word) return result
  const lowerFound = await lookup(lower)
  if (!lowerFound) return result
  const lowerLanguage = selectLanguage(lowerFound, languages)
  if (lowerLanguage || !result) {
    return { response: lowerFound, language: lowerLanguage }
  }
  return result
}

/**
 * Dictionary entries from the English Wiktionary.
 * Sends the selected word to Wikimedia.
 * The definitions are translated on-device into the target language,
 * downloading the model when needed.
 */
export const wiktionaryBackend: HoverCardBackend<
  DictionaryInput,
  DictionaryOutput
> = {
  id: "wiktionary",

  async isAvailable() {
    return true
  },

  async run(input, { signal, ctx }) {
    const word = input.word
    const targetLanguage = toTranslatorLanguage(ctx.targetLanguage)
    const candidates = await detectLanguageCandidates(
      word,
      signal,
      ctx.pageLang,
    )
    if (
      candidates.length > 0 &&
      toTranslatorLanguage(candidates[0].language) === targetLanguage
    ) {
      throw new HoverCardError("notApplicable", "Already in user's language")
    }

    const found = await lookupWord(
      word,
      candidates
        .map((c) => c.language)
        .filter((l) => toTranslatorLanguage(l) !== targetLanguage),
    )
    signal.throwIfAborted()
    if (!found) throw new HoverCardError("notFound", "No entry")

    const { response, language } = found
    logHoverCard("wiktionary languages:", Object.keys(response), "->", language)
    if (!language) {
      throw new HoverCardError("notFound", "No entry in the language")
    }

    const parsed = parseEntries(response[language])
    let entries = parsed.entries
    let languageName = parsed.languageName

    // Show the lemma's definitions for an inflected form.
    if (parsed.lemma && parsed.lemma !== word) {
      const lemmaResponse = await lookup(parsed.lemma).catch(() => null)
      signal.throwIfAborted()
      const lemmaEntries = lemmaResponse?.[language]
      if (lemmaEntries?.length) {
        const lemmaParsed = parseEntries(lemmaEntries)
        entries = lemmaParsed.entries
        languageName = lemmaParsed.languageName ?? languageName
      }
    }
    if (entries.length === 0) {
      throw new HoverCardError("notFound", "No definition")
    }

    const sourceLanguage = toTranslatorLanguage(language)
    const [translated, gloss, setup] = await Promise.all([
      translateDefinitions(entries, parsed.formOf, targetLanguage, {
        signal,
        onProgress: ctx.onProgress,
      }),
      translateTexts([word], sourceLanguage, targetLanguage, {
        signal,
        onProgress: ctx.onProgress,
      }),
      // The definitions stay in English until it is set up, e.g. on Opera.
      translatorSetupNeeded(targetLanguage),
    ])

    return {
      word,
      lemma: parsed.lemma,
      formOf: translated.formOf,
      gloss: gloss?.[0],
      sourceLanguage,
      targetLanguage,
      entries: translated.entries,
      url: wiktionaryPageUrl(parsed.lemma ?? word, languageName),
      ...(setup != null && { setup }),
    }
  },
}

/**
 * Translate the English definitions, or keep them as they are when the
 * target language cannot be translated into (e.g. it is English).
 */
async function translateDefinitions(
  entries: { partOfSpeech: string; senses: string[] }[],
  formOf: string | undefined,
  targetLanguage: string,
  opts: { signal: AbortSignal; onProgress?: (fraction: number) => void },
): Promise<{ entries: DictionaryEntry[]; formOf?: string }> {
  // Flatten to translate in one go: [formOf?, pos, senses..., pos, ...]
  const texts = [
    ...(formOf ? [formOf] : []),
    ...entries.flatMap((e) => [e.partOfSpeech, ...e.senses]),
  ]
  const result = await translateTexts(
    texts,
    DEFINITION_LANGUAGE,
    targetLanguage,
    opts,
  )
  if (!result) {
    return {
      formOf,
      entries: entries.map((e) => ({
        partOfSpeech: e.partOfSpeech,
        senses: e.senses.map((text) => ({ text })),
      })),
    }
  }

  let i = 0
  const next = () => result[i++]
  const translatedFormOf = formOf ? next() : undefined
  return {
    formOf: translatedFormOf,
    entries: entries.map((e) => ({
      partOfSpeech: next(),
      senses: e.senses.map((original) => ({ text: next(), original })),
    })),
  }
}
