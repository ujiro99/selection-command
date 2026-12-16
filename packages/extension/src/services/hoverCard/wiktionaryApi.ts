/**
 * Client of the English Wiktionary definition API.
 * Runs in the service worker, which can fetch regardless of the page's CORS
 * and CSP. Definitions are written in English for words of any language.
 * Content is CC BY-SA 4.0; the card shows the source.
 */

import { WORD_MAX_LENGTH } from "./word"

const WIKTIONARY_ORIGIN = "https://en.wiktionary.org"

/** License of Wiktionary content, which the card must show. */
export const WIKTIONARY_LICENSE_URL =
  "https://creativecommons.org/licenses/by-sa/4.0/"

export type WiktionaryRawDefinition = {
  /** HTML. */
  definition: string
}

export type WiktionaryRawEntry = {
  partOfSpeech: string
  /** English name of the language, e.g. "English", "Japanese". */
  language: string
  definitions: WiktionaryRawDefinition[]
}

/** Entries keyed by language code, e.g. { en: [...], fr: [...] }. */
export type WiktionaryResponse = Record<string, WiktionaryRawEntry[]>

export type FetchWiktionaryProps = { word: string }

export type FetchWiktionaryResult =
  | { status: "found"; data: WiktionaryResponse }
  | { status: "notFound" }
  | { status: "error"; message: string }

// Give up on a stalled request so that the card can fall back.
const WIKTIONARY_FETCH_TIMEOUT_MS = 10_000

// MediaWiki section ids use underscores for spaces, e.g. "#Old_English".
export const wiktionaryPageUrl = (word: string, languageName?: string) =>
  `${WIKTIONARY_ORIGIN}/wiki/${encodeURIComponent(word)}` +
  (languageName
    ? `#${encodeURIComponent(languageName.replace(/ /g, "_"))}`
    : "")

export async function fetchWiktionaryDefinition({
  word,
}: FetchWiktionaryProps): Promise<FetchWiktionaryResult> {
  // The word comes in a message: send only one that the card would look up.
  const trimmed = typeof word === "string" ? word.trim() : ""
  if (trimmed.length === 0 || trimmed.length > WORD_MAX_LENGTH) {
    return { status: "error", message: "Not a word to look up" }
  }
  word = trimmed
  const url = `${WIKTIONARY_ORIGIN}/api/rest_v1/page/definition/${encodeURIComponent(word)}`
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(WIKTIONARY_FETCH_TIMEOUT_MS),
      headers: {
        // Wikimedia asks browser clients to identify themselves this way.
        "Api-User-Agent":
          "SelectionCommand (https://github.com/ujiro99/selection-command)",
      },
    })
    if (res.status === 404) return { status: "notFound" }
    if (!res.ok) return { status: "error", message: `HTTP ${res.status}` }
    const data: unknown = await res.json()
    // The entries are checked where they are read (parseEntries).
    if (data == null || typeof data !== "object" || Array.isArray(data)) {
      return { status: "error", message: "Unexpected response" }
    }
    return { status: "found", data: data as WiktionaryResponse }
  } catch (e) {
    return { status: "error", message: String(e) }
  }
}
