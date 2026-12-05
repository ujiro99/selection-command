import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { wiktionaryBackend } from "../backends/wiktionary"
import * as language from "../language"
import { Ipc } from "@/services/ipc"
import type { WiktionaryResponse } from "../wiktionaryApi"
import fixtures from "./fixtures/wiktionary.json"

const responses = fixtures as Record<string, WiktionaryResponse>

describe("wiktionaryBackend", () => {
  const signal = new AbortController().signal
  const ctx = { targetLanguage: "ja" }
  let send: { mock: { calls: unknown[] } }

  const mockCandidates = (languages: string[]) =>
    vi
      .spyOn(language, "detectLanguageCandidates")
      .mockResolvedValue(
        languages.map((l) => ({ language: l, source: "pageLang" as const })),
      )

  const stubTranslator = (available: boolean) =>
    vi.stubGlobal("Translator", {
      availability: async () => (available ? "available" : "downloadable"),
      create: async () => ({
        translate: async (text: string) => `[ja]${text}`,
        destroy: () => {},
      }),
    })

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {})
    send = vi.spyOn(Ipc, "send").mockImplementation((async (
      _command: unknown,
      param: { word: string },
    ) => {
      const data = responses[param.word]
      return data ? { status: "found", data } : { status: "notFound" }
    }) as never)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("HC-WB-01: shows the lemma's entries with translated definitions", async () => {
    mockCandidates(["en"])
    stubTranslator(true)

    const output = await wiktionaryBackend.run(
      { word: "running" },
      { signal, ctx },
    )
    expect(send).toHaveBeenCalledTimes(2)
    expect(output.lemma).toBe("run")
    expect(output.gloss).toBe("[ja]running")
    expect(output.formOf).toBe("[ja]present participle and gerund of run")
    expect(output.entries[0]).toEqual({
      partOfSpeech: "[ja]Verb",
      senses: expect.arrayContaining([
        { text: "[ja]To move swiftly.", original: "To move swiftly." },
      ]),
    })
    expect(output.url).toBe("https://en.wiktionary.org/wiki/run#English")
  })

  it("HC-WB-02: keeps English definitions when the translator is not ready", async () => {
    mockCandidates(["en"])
    stubTranslator(false)

    const output = await wiktionaryBackend.run({ word: "run" }, { signal, ctx })
    expect(output.gloss).toBeUndefined()
    expect(output.entries[0].senses[0]).toEqual({ text: "To move swiftly." })
  })

  it("HC-WB-03: picks the entry in the detected language", async () => {
    mockCandidates(["nl", "en"])
    stubTranslator(false)

    const output = await wiktionaryBackend.run(
      { word: "gift" },
      { signal, ctx },
    )
    expect(output.sourceLanguage).toBe("nl")
    expect(output.url).toBe("https://en.wiktionary.org/wiki/gift#Dutch")
  })

  it("HC-WB-04: is not found when there is no entry", async () => {
    mockCandidates(["en"])
    stubTranslator(false)

    await expect(
      wiktionaryBackend.run({ word: "zzqqxx" }, { signal, ctx }),
    ).rejects.toMatchObject({ kind: "notFound" })
  })

  it("HC-WB-05: is not applicable for a word in the user's language", async () => {
    mockCandidates(["ja"])

    await expect(
      wiktionaryBackend.run({ word: "翻訳" }, { signal, ctx }),
    ).rejects.toMatchObject({ kind: "notApplicable" })
    expect(send).not.toHaveBeenCalled()
  })
})
