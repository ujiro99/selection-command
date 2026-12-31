import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { __test, translatorSetupNeeded } from "../translatorSetup"
import { chromeTranslatorBackend } from "../backends/chromeTranslator"
import { translateSiteBackend } from "../backends/translateSite"
import { translateProvider } from "../providers/translate"
import { dictionaryProvider } from "../providers/dictionary"

const { isOpera, clearChecked } = __test

const OPERA_BRANDS = [
  { brand: "Chromium", version: "140" },
  { brand: "Opera", version: "125" },
]

function stubBrowser(brands: { brand: string; version: string }[] | null) {
  vi.stubGlobal("navigator", {
    ...navigator,
    userAgent: brands ? "Mozilla/5.0" : "Mozilla/5.0 Chrome/140 OPR/125.0",
    userAgentData: brands ? { brands } : undefined,
  })
}

/** Availability by pair, e.g. { "en>ja": "unavailable" }; "available" otherwise. */
function stubTranslator(byPair: Record<string, AIAvailability>) {
  const availability = vi.fn(
    async (p: { sourceLanguage: string; targetLanguage: string }) =>
      byPair[`${p.sourceLanguage}>${p.targetLanguage}`] ?? "available",
  )
  vi.stubGlobal("Translator", { availability })
  return availability
}

describe("translatorSetup", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {})
    clearChecked()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("HC-OS-01: Opera をブランドで判定する", () => {
    stubBrowser(OPERA_BRANDS)
    expect(isOpera()).toBe(true)
    stubBrowser([{ brand: "Google Chrome", version: "140" }])
    expect(isOpera()).toBe(false)
  })

  it("HC-OS-02: ブランドがないときは User-Agent の OPR で判定する", () => {
    stubBrowser(null)
    expect(isOpera()).toBe(true)
  })

  it("HC-OS-03: 正常系: Opera で AI がオフなら、オンにするよう案内する", async () => {
    stubBrowser(OPERA_BRANDS)
    stubTranslator({ "en>ja": "unavailable", "en>es": "unavailable" })
    expect(await translatorSetupNeeded("ja")).toBe("enableAi")
  })

  it("HC-OS-04: 正常系: Opera でモデルがまだないなら、ダウンロードを案内する", async () => {
    stubBrowser(OPERA_BRANDS)
    stubTranslator({ "en>ja": "downloadable" })
    expect(await translatorSetupNeeded("ja")).toBe("downloadModel")
  })

  it("HC-OS-15: 正常系: モデルをダウンロード中なら、終わるのを待つよう案内する", async () => {
    stubBrowser(OPERA_BRANDS)
    stubTranslator({ "en>ja": "downloading" })
    expect(await translatorSetupNeeded("ja")).toBe("modelDownloading")
  })

  it("HC-OS-05: 正常系: 翻訳先だけが使えないなら、案内しない", async () => {
    stubBrowser(OPERA_BRANDS)
    stubTranslator({ "en>tr": "unavailable" })
    expect(await translatorSetupNeeded("tr")).toBeNull()
  })

  it("HC-OS-12: 正常系: 翻訳先が使えず、ほかの組がダウンロードできるなら、案内しない", async () => {
    // Opera then tells the pairs apart: the target is not supported.
    stubBrowser(OPERA_BRANDS)
    stubTranslator({ "en>tr": "unavailable", "en>es": "downloadable" })
    expect(await translatorSetupNeeded("tr")).toBeNull()
  })

  it("HC-OS-06: 正常系: 使えるなら案内しない", async () => {
    stubBrowser(OPERA_BRANDS)
    stubTranslator({})
    expect(await translatorSetupNeeded("ja-JP")).toBeNull()
  })

  it("HC-OS-07: 翻訳先が英語なら、スペイン語からで確かめる", async () => {
    stubBrowser(OPERA_BRANDS)
    const availability = stubTranslator({})
    await translatorSetupNeeded("en-US")
    expect(availability).toHaveBeenCalledWith({
      sourceLanguage: "es",
      targetLanguage: "en",
    })
  })

  it("HC-OS-14: 続けて確かめるときは、availability を呼び直さない", async () => {
    stubBrowser(OPERA_BRANDS)
    const availability = stubTranslator({
      "en>ja": "unavailable",
      "en>es": "unavailable",
    })
    await translatorSetupNeeded("ja")
    expect(await translatorSetupNeeded("ja")).toBe("enableAi")
    expect(availability).toHaveBeenCalledTimes(2)
  })

  it("HC-OS-08: Opera 以外では確かめない", async () => {
    stubBrowser([{ brand: "Google Chrome", version: "140" }])
    const availability = stubTranslator({ "en>ja": "unavailable" })
    expect(await translatorSetupNeeded("ja")).toBeNull()
    expect(availability).not.toHaveBeenCalled()
  })

  it("HC-OS-09: 異常系: availability が失敗したら案内しない", async () => {
    stubBrowser(OPERA_BRANDS)
    vi.stubGlobal("Translator", {
      availability: vi.fn().mockRejectedValue(new Error("boom")),
    })
    expect(await translatorSetupNeeded("ja")).toBeNull()
  })

  it("HC-OS-10: 正常系: 案内が要るときは、組み込み翻訳を飛ばし、翻訳サイトに案内を付ける", async () => {
    stubBrowser(OPERA_BRANDS)
    stubTranslator({ "en>ja": "unavailable", "en>es": "unavailable" })
    const ctx = { targetLanguage: "ja" }
    expect(await chromeTranslatorBackend.isAvailable(ctx)).toBe(false)
    const output = await translateSiteBackend.run(
      { text: "Hello" },
      { signal: new AbortController().signal, ctx },
    )
    expect(output.reason).toBe("enableAi")
  })

  it("HC-OS-11: 正常系: 案内が要らないときは、翻訳サイトに案内を付けない", async () => {
    stubBrowser([{ brand: "Google Chrome", version: "140" }])
    stubTranslator({})
    const ctx = { targetLanguage: "ja" }
    expect(await chromeTranslatorBackend.isAvailable(ctx)).toBe(true)
    const output = await translateSiteBackend.run(
      { text: "Hello" },
      { signal: new AbortController().signal, ctx },
    )
    expect(output.reason).toBeUndefined()
  })

  it("HC-OS-13: 案内つきの結果はキャッシュしない", () => {
    const siteUrl = "https://translate.google.com/"
    expect(
      translateProvider.isCacheable?.({ siteUrl, reason: "enableAi" }),
    ).toBe(false)
    expect(translateProvider.isCacheable?.({ siteUrl })).toBe(true)
  })

  it("HC-OS-16: 案内つきの辞書の結果はキャッシュしない", () => {
    const output = {
      word: "run",
      sourceLanguage: "en",
      targetLanguage: "ja",
      entries: [],
    }
    expect(
      dictionaryProvider.isCacheable?.({ ...output, setup: "enableAi" }),
    ).toBe(false)
    expect(dictionaryProvider.isCacheable?.(output)).toBe(true)
  })
})
