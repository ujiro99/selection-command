import { describe, it, expect } from "vitest"
import { parseEntries, selectLanguage, __test } from "../wiktionary"
import type { WiktionaryResponse } from "../wiktionaryApi"
import fixtures from "./fixtures/wiktionary.json"

const { formOfLemma, htmlToText } = __test

// Trimmed responses of the English Wiktionary definition API.
const responses = fixtures as Record<string, WiktionaryResponse>

describe("htmlToText", () => {
  it("HC-WK-01: strips tags and nested lists", () => {
    expect(
      htmlToText(
        'Moving at a <a href="/wiki/run">run</a>.\n<ol><li>Of a horse.</li></ol>',
      ),
    ).toBe("Moving at a run.")
  })
})

describe("formOfLemma", () => {
  it("HC-WK-02: returns the lemma of a form-of definition", () => {
    const [verb] = responses.running.en
    expect(formOfLemma(verb.definitions[0].definition)).toBe("run")
  })

  it("HC-WK-03: returns null for a regular definition", () => {
    expect(formOfLemma("Something given to another.")).toBeNull()
  })
})

describe("selectLanguage", () => {
  it("HC-WK-04: picks the first candidate with entries", () => {
    expect(selectLanguage(responses.gift, ["nl", "en"])).toBe("nl")
    expect(selectLanguage(responses.gift, ["en-US", "nl"])).toBe("en")
  })

  it("HC-WK-05: returns null when no candidate has entries", () => {
    expect(selectLanguage(responses.gift, ["fr"])).toBeNull()
  })
})

describe("parseEntries", () => {
  it("HC-WK-10: 異常系: 想定外の形の応答は、その部分を飛ばして例外にしない", () => {
    const parsed = parseEntries([
      { partOfSpeech: "Noun" },
      { partOfSpeech: "Verb", definitions: [{}, { definition: "to run" }] },
    ] as never)
    expect(parsed.entries).toEqual([
      expect.objectContaining({ partOfSpeech: "Verb", senses: ["to run"] }),
    ])
    expect(parseEntries(null as never).entries).toEqual([])
  })

  it("HC-WK-06: replaces a form-of entry with its lemma", () => {
    const parsed = parseEntries(responses.running.en)
    expect(parsed.lemma).toBe("run")
    expect(parsed.formOf).toBe("present participle and gerund of run")
    // The Verb entry is only "form of", so it is not listed.
    expect(parsed.entries.map((e) => e.partOfSpeech)).toEqual([
      "Adjective",
      "Adverb",
      "Noun",
    ])
  })

  it("HC-WK-07: skips the Symbol entry", () => {
    const parsed = parseEntries(responses.run.en)
    expect(parsed.lemma).toBeUndefined()
    expect(parsed.entries[0].partOfSpeech).toBe("Verb")
    expect(parsed.entries[0].senses[0]).toBe("To move swiftly.")
  })

  it("HC-WK-08: merges entries that share a part of speech", () => {
    const entry = (definitions: string[]) => ({
      partOfSpeech: "Noun",
      language: "French",
      definitions: definitions.map((definition) => ({ definition })),
    })
    const parsed = parseEntries([
      entry(["cat", "tomcat"]),
      entry(["chat (online discussion)", "extra one"]),
    ])
    expect(parsed.entries).toEqual([
      {
        partOfSpeech: "Noun",
        senses: ["cat", "tomcat", "chat (online discussion)"],
      },
    ])
  })

  it("HC-WK-09: shows a repeated definition once", () => {
    const entry = (definitions: string[]) => ({
      partOfSpeech: "Noun",
      language: "English",
      definitions: definitions.map((definition) => ({ definition })),
    })
    const parsed = parseEntries([
      entry(["Deployment.", "Deployment.", "Expansion."]),
      entry(["Expansion.", "Unfolding."]),
    ])
    expect(parsed.entries[0].senses).toEqual([
      "Deployment.",
      "Expansion.",
      "Unfolding.",
    ])
  })
})
