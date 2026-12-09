import { toTranslatorLanguage } from "./language"
import type { WiktionaryRawEntry, WiktionaryResponse } from "./wiktionaryApi"

// Keep the card short; the full entry is one click away.
const MAX_PARTS_OF_SPEECH = 3
const MAX_SENSES = 3

// Not a word sense, e.g. "run" has a Symbol entry (an ISO 639 code).
const SKIPPED_PARTS_OF_SPEECH = new Set(["Symbol"])

export type ParsedEntry = {
  partOfSpeech: string
  senses: string[]
}

export type ParsedLookup = {
  entries: ParsedEntry[]
  /**
   * Set when the word is an inflected form, e.g. "run" for "running".
   * Taken from the first part of speech whose senses are all "form of".
   */
  lemma?: string
  /** The "form of" sense, e.g. "present participle and gerund of run". */
  formOf?: string
  /**
   * English name of the language of the entries, e.g. "English".
   * Entries under one language code may differ, e.g. "Translingual".
   */
  languageName?: string
}

// Nested lists hold sub-senses and examples; the card shows only the gloss.
const REMOVED_ELEMENTS = "ol, ul, dl, sup, style, .HQToggle"

/**
 * Convert a definition (HTML) to plain text.
 * DOMParser creates an inert document, so no script or resource is loaded.
 */
function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html")
  doc.body.querySelectorAll(REMOVED_ELEMENTS).forEach((e) => e.remove())
  return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim()
}

/** The lemma of a "form of" definition, or null for a regular definition. */
function formOfLemma(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, "text/html")
  if (!doc.querySelector(".form-of-definition")) return null
  const link = doc.querySelector(".form-of-definition-link")
  const lemma = link?.textContent?.trim()
  return lemma ? lemma : null
}

/**
 * Pick the language of the entries to show.
 * Candidates are in priority order; the first one Wiktionary has wins.
 * e.g. "gift" has both English and German entries.
 */
export function selectLanguage(
  response: WiktionaryResponse,
  candidates: string[],
): string | null {
  const keys = Object.keys(response).filter((k) => response[k]?.length > 0)
  for (const candidate of candidates) {
    const lang = toTranslatorLanguage(candidate)
    const key = keys.find((k) => toTranslatorLanguage(k) === lang)
    if (key) return key
  }
  return null
}

export function parseEntries(entries: WiktionaryRawEntry[]): ParsedLookup {
  const result: ParsedLookup = { entries: [] }
  // The response is not validated: skip what is not in the expected shape.
  if (!Array.isArray(entries)) return result
  for (const entry of entries) {
    if (!Array.isArray(entry?.definitions)) continue
    if (SKIPPED_PARTS_OF_SPEECH.has(entry.partOfSpeech)) continue
    const senses: string[] = []
    let lemma: string | null = null
    let formOf: string | null = null
    let allFormOf = true
    for (const def of entry.definitions) {
      if (typeof def?.definition !== "string") continue
      const text = htmlToText(def.definition)
      if (!text) continue
      const defLemma = formOfLemma(def.definition)
      if (defLemma == null) {
        allFormOf = false
      } else if (lemma == null) {
        lemma = defLemma
        formOf = text
      }
      // Wiktionary may repeat a definition, e.g. under different senses.
      if (senses.length < MAX_SENSES && !senses.includes(text)) {
        senses.push(text)
      }
    }
    if (senses.length === 0) continue

    // An entry made only of "form of" senses is replaced by the lemma's.
    if (allFormOf && lemma != null && formOf != null) {
      if (result.lemma == null) {
        result.lemma = lemma
        result.formOf = formOf
        result.languageName ??= entry.language
      }
      continue
    }
    // Entries of different etymologies may share a part of speech.
    const same = result.entries.find(
      (e) => e.partOfSpeech === entry.partOfSpeech,
    )
    if (same) {
      const added = senses.filter((s) => !same.senses.includes(s))
      same.senses.push(...added.slice(0, MAX_SENSES - same.senses.length))
    } else if (result.entries.length < MAX_PARTS_OF_SPEECH) {
      result.entries.push({ partOfSpeech: entry.partOfSpeech, senses })
      result.languageName ??= entry.language
    }
  }
  return result
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  htmlToText,
  formOfLemma,
}
