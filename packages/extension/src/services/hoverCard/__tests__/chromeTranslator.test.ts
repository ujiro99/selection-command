import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  chromeTranslatorBackend,
  CREATE_STALL_TIMEOUT_MS,
} from "../backends/chromeTranslator"
import { HoverCardError } from "../types"
import * as language from "../language"

type Availability = "unavailable" | "downloadable" | "downloading" | "available"

describe("chromeTranslatorBackend", () => {
  const signal = new AbortController().signal
  const ctx = { targetLanguage: "ja" }

  let availability: Record<string, Availability>
  let create: ReturnType<typeof vi.fn>

  const mockCandidates = (languages: string[]) =>
    vi
      .spyOn(language, "detectLanguageCandidates")
      .mockResolvedValue(
        languages.map((l) => ({ language: l, source: "pageLang" as const })),
      )

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {})
    availability = {}
    create = vi.fn(async ({ sourceLanguage, targetLanguage }) => ({
      translate: async (text: string) =>
        `${sourceLanguage}>${targetLanguage}:${text}`,
      destroy: () => {},
    }))
    vi.stubGlobal("Translator", {
      availability: async ({
        sourceLanguage,
        targetLanguage,
      }: AITranslatorLanguagePair) =>
        availability[`${sourceLanguage}>${targetLanguage}`] ?? "unavailable",
      create,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("HC-T-01: skips a candidate whose pair is unsupported", async () => {
    // e.g. CLD guessed "ky" for "Hello world".
    mockCandidates(["ky", "en"])
    availability = { "en>ja": "available" }

    const output = await chromeTranslatorBackend.run(
      { text: "Hello world" },
      { signal, ctx },
    )
    expect(output).toEqual({
      text: "en>ja:Hello world",
      sourceLanguage: "en",
      targetLanguage: "ja",
    })
  })

  it("HC-T-05: is unsupported when the detected language cannot be translated", async () => {
    // e.g. CLD reliably detected Icelandic, which the Translator API lacks.
    vi.spyOn(language, "detectLanguageCandidates").mockResolvedValue([
      { language: "is", source: "chrome.i18n" },
      { language: "en", source: "userLanguage" },
    ])
    availability = { "en>ja": "available" }

    await expect(
      chromeTranslatorBackend.run(
        { text: "109 létust í eldsvoða í diskóteki" },
        { signal, ctx },
      ),
    ).rejects.toMatchObject({ kind: "unsupported" })
    expect(create).not.toHaveBeenCalled()
  })

  it("HC-T-06: moves on from CLD's guess for short text", async () => {
    vi.spyOn(language, "detectLanguageCandidates").mockResolvedValue([
      { language: "en", source: "pageLang" },
      { language: "ky", source: "chrome.i18nGuess" },
    ])
    availability = { "en>ja": "available" }

    const output = await chromeTranslatorBackend.run(
      { text: "Hello" },
      { signal, ctx },
    )
    expect(output.sourceLanguage).toBe("en")
  })

  it("HC-T-02: is not applicable when the top candidate is the user's language", async () => {
    mockCandidates(["ja", "en"])
    availability = { "en>ja": "available" }

    await expect(
      chromeTranslatorBackend.run({ text: "翻訳" }, { signal, ctx }),
    ).rejects.toMatchObject({ kind: "notApplicable" })
  })

  it("HC-T-03: is unsupported when no candidate can be translated", async () => {
    mockCandidates(["ky", "uz"])

    await expect(
      chromeTranslatorBackend.run({ text: "good morning" }, { signal, ctx }),
    ).rejects.toMatchObject({ kind: "unsupported" })
  })

  it("HC-T-04: aborts create() when the download stalls", async () => {
    vi.useFakeTimers()
    mockCandidates(["de"])
    availability = { "de>ja": "downloadable" }
    let createSignal: AbortSignal | undefined
    create.mockImplementation(
      ({ signal }: AITranslatorCreateOptions) =>
        new Promise((_, reject) => {
          createSignal = signal
          signal?.addEventListener("abort", () => reject(signal.reason))
        }),
    )

    const result = chromeTranslatorBackend.run(
      { text: "Guten Morgen" },
      { signal, ctx },
    )
    const assertion = expect(result).rejects.toBeInstanceOf(HoverCardError)
    await vi.advanceTimersByTimeAsync(CREATE_STALL_TIMEOUT_MS)
    await assertion
    expect(createSignal?.aborted).toBe(true)
  })
})
