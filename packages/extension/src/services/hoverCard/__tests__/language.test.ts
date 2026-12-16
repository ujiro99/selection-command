import { describe, it, expect, vi, afterEach, beforeEach } from "vitest"
import {
  toTranslatorLanguage,
  detectLanguageCandidates,
  isDetected,
  __test,
} from "../language"

const { isScriptCompatible } = __test

describe("toTranslatorLanguage", () => {
  it.each([
    ["ja", "ja"],
    ["en-US", "en"],
    ["pt_BR", "pt"],
    ["zh", "zh"],
    ["zh-CN", "zh"],
    ["zh-Hans", "zh"],
    ["zh-TW", "zh-Hant"],
    ["zh-HK", "zh-Hant"],
    ["zh-Hant", "zh-Hant"],
    ["zh_TW", "zh-Hant"],
    // Deprecated codes that CLD still returns.
    ["iw", "he"],
    ["in", "id"],
  ])("HC-L-01: normalizes %s to %s", (tag, expected) => {
    expect(toTranslatorLanguage(tag)).toBe(expected)
  })
})

describe("isScriptCompatible", () => {
  it.each([
    ["en", "hello", true],
    ["ja", "hello", false],
    ["ko", "test", false],
    ["sr", "hello", true],
    ["ja", "こんにちは", true],
    ["en", "こんにちは", false],
    ["ja-JP", "翻訳", true],
    ["ru", "привет", true],
    ["ja", "1234", true],
  ])("HC-L-06: %s for %s is %s", (lang, text, expected) => {
    expect(isScriptCompatible(lang, text)).toBe(expected)
  })
})

describe("detectLanguageCandidates", () => {
  const signal = new AbortController().signal

  const mockI18n = (result: chrome.i18n.LanguageDetectionResult) => {
    chrome.i18n.detectLanguage = vi.fn((_text, callback) =>
      callback(result),
    ) as unknown as typeof chrome.i18n.detectLanguage
  }

  const mockUserLanguages = (languages: string[]) => {
    Object.defineProperty(navigator, "languages", {
      value: languages,
      configurable: true,
    })
  }

  const languagesOf = (c: { language: string }[]) => c.map((x) => x.language)

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {})
    mockUserLanguages(["ja", "en-US"])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    // Remove the own property to restore the prototype getter.
    Reflect.deleteProperty(navigator, "languages")
  })

  it("HC-L-02: uses CLD first for long text even when not reliable", async () => {
    // CLD reports isReliable: false even for a clear French sentence.
    mockI18n({
      isReliable: false,
      languages: [{ language: "fr", percentage: 100 }],
    })

    const c = await detectLanguageCandidates(
      "Bonjour le monde, comment allez-vous ?",
      signal,
      "en",
    )
    // Tried first, but not trusted as a detection.
    expect(c[0]).toEqual({ language: "fr", source: "chrome.i18nGuess" })
    expect(isDetected(c[0])).toBe(false)
  })

  it("HC-L-12: tries the page language after CLD's unreliable guess", async () => {
    // Measured on Chrome: an English phrase as Luxembourgish, 100%.
    mockI18n({
      isReliable: false,
      languages: [{ language: "lb", percentage: 100 }],
    })
    const c = await detectLanguageCandidates(
      "Goals, the goal frame in association football",
      signal,
      "en",
    )
    expect(c.slice(0, 2)).toEqual([
      { language: "lb", source: "chrome.i18nGuess" },
      { language: "en", source: "pageLang" },
    ])
  })

  it("HC-L-03: does not trust CLD's guess for a short word", async () => {
    // Measured on Chromium: "hello" -> sr, percentage 100.
    mockI18n({
      isReliable: false,
      languages: [{ language: "sr", percentage: 100 }],
    })

    const c = await detectLanguageCandidates("hello", signal, "en")
    expect(c[0]).toEqual({ language: "en", source: "pageLang" })
    // The guess remains as the last resort.
    expect(c.at(-1)).toEqual({ language: "sr", source: "chrome.i18nGuess" })
  })

  it("HC-L-04: skips a page language whose script does not match", async () => {
    // An English word on a Japanese page.
    mockI18n({
      isReliable: false,
      languages: [{ language: "ko", percentage: 100 }],
    })

    const c = await detectLanguageCandidates("test", signal, "ja")
    expect(languagesOf(c)).toEqual(["en-US"])
  })

  it("HC-L-05: uses CLD for short text when it is reliable", async () => {
    mockI18n({
      isReliable: true,
      languages: [{ language: "de", percentage: 100 }],
    })

    const c = await detectLanguageCandidates("Guten Morgen", signal, "en")
    expect(languagesOf(c)).toEqual(["de", "en"])
  })

  it("HC-L-07: falls back to the user's languages and English", async () => {
    mockI18n({
      isReliable: false,
      languages: [{ language: "und", percentage: 100 }],
    })
    mockUserLanguages(["ja", "fr"])

    const c = await detectLanguageCandidates("network", signal)
    expect(c).toEqual([
      { language: "fr", source: "userLanguage" },
      { language: "en", source: "fallback" },
    ])
  })

  it("HC-L-08: keeps the user's language for text in that language", async () => {
    mockI18n({
      isReliable: false,
      languages: [{ language: "ja", percentage: 100 }],
    })

    const c = await detectLanguageCandidates("翻訳", signal)
    expect(c[0].language).toBe("ja")
  })

  it("HC-L-09: returns no candidates when nothing fits", async () => {
    mockI18n({
      isReliable: false,
      languages: [{ language: "und", percentage: 100 }],
    })
    mockUserLanguages(["en"])

    const c = await detectLanguageCandidates("привет", signal, "ja")
    expect(c).toEqual([])
  })
})
