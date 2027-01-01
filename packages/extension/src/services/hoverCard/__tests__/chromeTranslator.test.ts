import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { chromeTranslatorBackend, __test } from "../backends/chromeTranslator"
import { HoverCardError } from "../types"
import { TRANSLATE_MAX_LENGTH } from "../providers/translateTypes"
import * as language from "../language"
import type { DetectedLanguage } from "../language"
import { spansText, type TextSpan } from "../textBlocks"
import { Storage } from "@/services/storage"

const {
  CREATE_STALL_TIMEOUT_MS,
  CREATE_LOAD_TIMEOUT_MS,
  getTranslator,
  MAX_TRANSLATORS,
  releaseTranslators,
  replaceClauseDashes,
  SLOW_MS_PER_CHAR,
  SLOW_MIN_MS,
  slowPairs,
  resetSlowPairsLoaded,
} = __test

type Availability = "unavailable" | "downloadable" | "downloading" | "available"

describe("chromeTranslatorBackend", () => {
  const signal = new AbortController().signal
  const ctx = { targetLanguage: "ja" }

  let availability: Record<string, Availability>
  let create: ReturnType<typeof vi.fn>

  const mockCandidates = (languages: (string | DetectedLanguage)[]) =>
    vi
      .spyOn(language, "detectLanguageCandidates")
      .mockResolvedValue(
        languages.map((l) =>
          typeof l === "string" ? { language: l, source: "pageLang" } : l,
        ),
      )

  // A translator that returns the text as it is.
  const mockEchoTranslator = () =>
    create.mockImplementation(async () => ({
      translate: async (text: string) => text,
      destroy: () => {},
    }))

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
    releaseTranslators()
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
      blocks: [{ kind: "paragraph", text: "en>ja:Hello world" }],
      sourceLanguage: "en",
      targetLanguage: "ja",
    })
  })

  it("HC-T-19: 正常系: ブロックごとに翻訳し、見出しやリストの構造を保つ", async () => {
    mockCandidates(["en"])
    availability = { "en>ja": "available" }

    const output = await chromeTranslatorBackend.run(
      {
        text: "Fruits\nApple\nBanana",
        blocks: [
          { kind: "heading", text: "Fruits", level: 2 },
          { kind: "listItem", text: "Apple", depth: 1, marker: "1." },
          { kind: "listItem", text: "Banana", depth: 1, marker: "2." },
        ],
      },
      { signal, ctx },
    )
    expect(output).toEqual({
      text: "en>ja:Fruits\nen>ja:Apple\nen>ja:Banana",
      blocks: [
        { kind: "heading", text: "en>ja:Fruits", level: 2 },
        { kind: "listItem", text: "en>ja:Apple", depth: 1, marker: "1." },
        { kind: "listItem", text: "en>ja:Banana", depth: 1, marker: "2." },
      ],
      sourceLanguage: "en",
      targetLanguage: "ja",
    })
  })

  it("HC-T-20: 正常系: 構造がないときは行ごとに翻訳する", async () => {
    mockCandidates(["en"])
    availability = { "en>ja": "available" }

    const output = await chromeTranslatorBackend.run(
      { text: "First line\n\n  Second line  " },
      { signal, ctx },
    )
    expect(output).toMatchObject({
      text: "en>ja:First line\nen>ja:Second line",
      blocks: [
        { kind: "paragraph", text: "en>ja:First line" },
        { kind: "paragraph", text: "en>ja:Second line" },
      ],
    })
  })

  it("HC-T-14: needs a click to download, naming the pair", async () => {
    mockCandidates(["fr"])
    availability = { "fr>ja": "downloadable" }
    create.mockRejectedValue(
      new DOMException("Requires a user gesture", "NotAllowedError"),
    )
    const error = await chromeTranslatorBackend
      .run({ text: "Bonjour tout le monde" }, { signal, ctx })
      .catch((e) => e)
    expect(error).toBeInstanceOf(HoverCardError)
    expect(error).toMatchObject({
      kind: "needsActivation",
      sourceLanguage: "fr",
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

  it("HC-T-09: does not translate text longer than the limit", async () => {
    mockCandidates(["en"])
    availability = { "en>ja": "available" }
    await expect(
      chromeTranslatorBackend.run(
        { text: "a".repeat(TRANSLATE_MAX_LENGTH + 1) },
        { signal, ctx },
      ),
    ).rejects.toMatchObject({ kind: "tooLong" })
    expect(create).not.toHaveBeenCalled()
  })

  it("HC-T-06: moves on from CLD's guess for short text", async () => {
    mockCandidates(["en", { language: "ky", source: "chrome.i18nGuess" }])
    availability = { "en>ja": "available" }

    const output = await chromeTranslatorBackend.run(
      { text: "Hello" },
      { signal, ctx },
    )
    expect(output.sourceLanguage).toBe("en")
  })

  it("HC-T-10: moves on from CLD's unreliable guess when it is unsupported", async () => {
    // Measured on Chrome: "lb" (Luxembourgish), 100%, isReliable: false.
    mockCandidates([{ language: "lb", source: "chrome.i18nGuess" }, "en"])
    availability = { "en>ja": "available" }
    const output = await chromeTranslatorBackend.run(
      { text: "Goals, the goal frame in association football" },
      { signal, ctx },
    )
    expect(output.sourceLanguage).toBe("en")
  })

  it("HC-T-11: tries the next language when the text comes back as it is", async () => {
    mockCandidates(["fr", "en"])
    availability = { "fr>ja": "available", "en>ja": "available" }
    create.mockImplementation(async ({ sourceLanguage }) => ({
      // Text that is not French comes back unchanged.
      translate: async (text: string) =>
        sourceLanguage === "fr" ? text : `訳:${text}`,
      destroy: () => {},
    }))
    const text = "Field goal, a scoring method used in football"
    const output = await chromeTranslatorBackend.run({ text }, { signal, ctx })
    expect(output).toMatchObject({ sourceLanguage: "en", text: `訳:${text}` })
  })

  it("HC-T-12: is unsupported when no language translates the text", async () => {
    // Offers the translation site instead of showing the text as it is.
    mockCandidates(["en"])
    availability = { "en>ja": "available" }
    mockEchoTranslator()
    await expect(
      chromeTranslatorBackend.run(
        { text: "Field goal, a scoring method used in football" },
        { signal, ctx },
      ),
    ).rejects.toMatchObject({ kind: "unsupported", sourceLanguage: "en" })
  })

  it("HC-T-13: accepts a short phrase that stays the same, e.g. a name", async () => {
    mockCandidates(["en"])
    availability = { "en>ja": "available" }
    mockEchoTranslator()
    const output = await chromeTranslatorBackend.run(
      { text: "Barack Obama" },
      { signal, ctx },
    )
    expect(output.text).toBe("Barack Obama")
  })

  it("HC-T-02: is not applicable when the text is detected in the user's language", async () => {
    mockCandidates([{ language: "ja", source: "chrome.i18n" }, "en"])
    availability = { "en>ja": "available" }

    await expect(
      chromeTranslatorBackend.run({ text: "翻訳" }, { signal, ctx }),
    ).rejects.toMatchObject({ kind: "notApplicable" })
  })

  it("HC-T-16: 正常系: 推測した言語が翻訳先と同じでも、次の候補で翻訳する", async () => {
    // A short French phrase on a Japanese page: CLD only guesses it.
    mockCandidates([
      { language: "ja", source: "pageLang" },
      { language: "fr", source: "chrome.i18nGuess" },
    ])
    availability = { "fr>ja": "available" }

    const output = await chromeTranslatorBackend.run(
      { text: "bon appétit" },
      { signal, ctx },
    )
    expect(output.sourceLanguage).toBe("fr")
  })

  it("HC-T-17: 異常系: 推測した言語が翻訳先と同じで、ほかの候補で訳せないときは翻訳不要とする", async () => {
    mockCandidates([
      { language: "ja", source: "pageLang" },
      { language: "ky", source: "chrome.i18nGuess" },
    ])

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

  it("HC-T-60: 正常系: ダウンロード済みのモデルは、進捗がなくても読み込みを待つ", async () => {
    // Seen on Opera for Windows: loading the model takes over 15 seconds,
    // with no download progress.
    vi.useFakeTimers()
    mockCandidates(["de"])
    availability = { "de>ja": "available" }
    let resolveCreate: (t: unknown) => void = () => {}
    create.mockImplementation(
      () => new Promise((resolve) => (resolveCreate = resolve)),
    )

    const result = chromeTranslatorBackend.run(
      { text: "Guten Morgen" },
      { signal, ctx },
    )
    await vi.advanceTimersByTimeAsync(CREATE_STALL_TIMEOUT_MS * 2)
    resolveCreate({ translate: async () => "おはよう", destroy: () => {} })
    expect((await result).text).toBe("おはよう")
  })

  it("HC-T-61: 異常系: ダウンロード済みのモデルでも、読み込みが長すぎれば諦める", async () => {
    vi.useFakeTimers()
    mockCandidates(["de"])
    availability = { "de>ja": "available" }
    create.mockImplementation(() => new Promise(() => {}))

    const result = chromeTranslatorBackend.run(
      { text: "Guten Morgen" },
      { signal, ctx },
    )
    const assertion = expect(result).rejects.toBeInstanceOf(HoverCardError)
    await vi.advanceTimersByTimeAsync(CREATE_LOAD_TIMEOUT_MS)
    await assertion
  })

  it("HC-T-18: 異常系: 停滞で諦めた後に作成された翻訳器は解放する", async () => {
    vi.useFakeTimers()
    mockCandidates(["de"])
    availability = { "de>ja": "downloadable" }
    const destroy = vi.fn()
    let resolveCreate: (t: unknown) => void = () => {}
    // create() ignores the abort and resolves later.
    create.mockImplementation(
      () => new Promise((resolve) => (resolveCreate = resolve)),
    )

    const result = chromeTranslatorBackend.run(
      { text: "Guten Morgen" },
      { signal, ctx },
    )
    const assertion = expect(result).rejects.toBeInstanceOf(HoverCardError)
    await vi.advanceTimersByTimeAsync(CREATE_STALL_TIMEOUT_MS)
    await assertion

    resolveCreate({ translate: async () => "", destroy })
    await vi.advanceTimersByTimeAsync(0)
    expect(destroy).toHaveBeenCalled()
  })

  it("HC-T-21: 正常系: 英語の節をつなぐダッシュはカンマにして翻訳する", async () => {
    // Measured on Chrome: the text after the dash is dropped otherwise.
    mockCandidates(["en"])
    availability = { "en>ja": "available" }
    const output = await chromeTranslatorBackend.run(
      { text: "It may seem trivial—but it adds up." },
      { signal, ctx },
    )
    expect(output.text).toBe("en>ja:It may seem trivial, but it adds up.")
  })

  it("HC-T-22: 正常系: 英語以外のダッシュはそのまま翻訳する", async () => {
    mockCandidates(["fr"])
    availability = { "fr>ja": "available" }
    const output = await chromeTranslatorBackend.run(
      { text: "Il est tard — je rentre." },
      { signal, ctx },
    )
    expect(output.text).toBe("fr>ja:Il est tard — je rentre.")
  })

  it("HC-T-23: 異常系: ダッシュを含む文がそのまま返ったときも未翻訳と判定する", async () => {
    mockCandidates(["en"])
    availability = { "en>ja": "available" }
    mockEchoTranslator()
    await expect(
      chromeTranslatorBackend.run(
        { text: "It may seem trivial—but it adds up." },
        { signal, ctx },
      ),
    ).rejects.toMatchObject({ kind: "unsupported", sourceLanguage: "en" })
  })
})

describe("inline styles", () => {
  const signal = new AbortController().signal
  const ctx = { targetLanguage: "ja" }
  let translate: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {})
    vi.spyOn(language, "detectLanguageCandidates").mockResolvedValue([
      { language: "en", source: "pageLang" },
    ])
    translate = vi.fn()
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => ({ translate, destroy: () => {} }),
    })
  })

  afterEach(() => {
    releaseTranslators()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const run = async (spans: TextSpan[]) => {
    const text = spansText(spans)
    const blocks = [{ kind: "paragraph" as const, text, spans }]
    const output = await chromeTranslatorBackend.run(
      { text, blocks },
      { signal, ctx },
    )
    return output.blocks[0]
  }
  const given = () => translate.mock.calls.map(([text]) => text)

  it("HC-T-26: 正常系: 太字は記号、コードは目印にして翻訳し、訳文に戻す", async () => {
    translate.mockResolvedValue("**重要**: {{1}} を実行")
    const block = await run([
      { text: "Important", bold: true },
      { text: ": run " },
      { text: "npm i", code: true },
    ])
    expect(given()).toEqual(["**Important**: run {{1}}"])
    expect(block).toEqual({
      kind: "paragraph",
      text: "重要: npm i を実行",
      spans: [
        { text: "重要", bold: true },
        { text: ": " },
        { text: "npm i", code: true },
        { text: " を実行" },
      ],
    })
  })

  it("HC-T-27: 異常系: 記号が崩れたら、記号なしで翻訳し直す", async () => {
    translate
      .mockResolvedValueOnce("サポートされていません**。")
      .mockResolvedValueOnce("サポートされていません</b>。")
      .mockResolvedValueOnce("サポートされていません。")
    const block = await run([
      { text: "It is " },
      { text: "not", bold: true },
      { text: " supported." },
    ])
    expect(given()).toEqual([
      "It is **not** supported.",
      "It is <b>not</b> supported.",
      "It is not supported.",
    ])
    expect(block).toEqual({
      kind: "paragraph",
      text: "サポートされていません。",
    })
  })

  it("HC-T-30: 異常系: 太字の記号だけが崩れたら、コードは残して翻訳し直す", async () => {
    translate
      .mockResolvedValueOnce("{{1}} を最初に実行**")
      .mockResolvedValueOnce("{{1}} を最初に実行</b>")
      .mockResolvedValueOnce("最初に {{1}} を実行")
    const block = await run([
      { text: "Run ", bold: true },
      { text: "npm i", bold: true, code: true },
      { text: " first" },
    ])
    expect(given()).toEqual([
      "**Run {{1}}** first",
      "<b>Run {{1}}</b> first",
      "Run {{1}} first",
    ])
    expect(block.spans).toEqual([
      { text: "最初に " },
      { text: "npm i", code: true },
      { text: " を実行" },
    ])
  })

  it("HC-T-31: 正常系: 英語以外からは、タグを使って翻訳する", async () => {
    vi.spyOn(language, "detectLanguageCandidates").mockResolvedValue([
      { language: "ja", source: "pageLang" },
    ])
    translate.mockResolvedValue("Lots of <b>useless operations</b>.")
    const spans = [
      { text: "無駄な操作", bold: true },
      { text: "がたくさんあります。" },
    ]
    const text = "無駄な操作がたくさんあります。"
    const output = await chromeTranslatorBackend.run(
      { text, blocks: [{ kind: "paragraph", text, spans }] },
      { signal, ctx: { targetLanguage: "en" } },
    )
    expect(given()).toEqual(["<b>無駄な操作</b>がたくさんあります。"])
    expect(output.blocks[0].spans).toEqual([
      { text: "Lots of " },
      { text: "useless operations", bold: true },
      { text: "." },
    ])
  })

  it("HC-T-32: 正常系: 英語の記号が崩れたら、タグで翻訳し直す", async () => {
    translate
      .mockResolvedValueOnce("卵、卵")
      .mockResolvedValueOnce("牛乳、<s>卵</s>")
    const block = await run([{ text: "Milk—" }, { text: "eggs", strike: true }])
    expect(given()).toEqual(["Milk, ~~eggs~~", "Milk, <s>eggs</s>"])
    expect(block.spans).toEqual([
      { text: "牛乳、" },
      { text: "卵", strike: true },
    ])
  })

  it("HC-T-33: 異常系: リンクの記号が崩れたら、太字は残して翻訳し直す", async () => {
    translate
      .mockResolvedValueOnce("**重要**: 文書]")
      .mockResolvedValueOnce("<b>重要</b>: <a>文書")
      .mockResolvedValueOnce("**重要**: 文書")
    const block = await run([
      { text: "Important", bold: true },
      { text: ": " },
      { text: "docs", link: true },
    ])
    expect(given()).toEqual([
      "**Important**: [docs]",
      "<b>Important</b>: <a>docs</a>",
      "**Important**: docs",
    ])
    expect(block.spans).toEqual([
      { text: "重要", bold: true },
      { text: ": 文書" },
    ])
  })

  it("HC-T-34: 境界値: コードだけを選んだときは、通常のテキストとして翻訳する", async () => {
    translate.mockResolvedValue("こんにちは")
    const block = await run([{ text: "hello world", code: true }])
    expect(given()).toEqual(["hello world"])
    expect(block).toEqual({ kind: "paragraph", text: "こんにちは" })
  })

  it("HC-T-28: 正常系: 全体が同じスタイルなら、記号を使わず訳文全体に付ける", async () => {
    translate.mockResolvedValue("これを読む")
    const block = await run([{ text: "Read this", bold: true }])
    expect(given()).toEqual(["Read this"])
    expect(block.spans).toEqual([{ text: "これを読む", bold: true }])
  })

  it("HC-T-29: 正常系: 太字の直後のダッシュもカンマにする", async () => {
    translate.mockResolvedValue("**些細**、しかし")
    await run([{ text: "Trivial", bold: true }, { text: "—but it adds up" }])
    expect(given()).toEqual(["**Trivial**, but it adds up"])
  })
})

describe("translator speed", () => {
  const signal = new AbortController().signal
  const ctx = { targetLanguage: "ja" }
  let clock: number
  let msPerChar: number
  let translate: ReturnType<typeof vi.fn>
  let stored: Record<string, boolean> | undefined

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {})
    vi.spyOn(language, "detectLanguageCandidates").mockResolvedValue([
      { language: "en", source: "pageLang" },
    ])
    clock = 0
    msPerChar = 0
    vi.spyOn(performance, "now").mockImplementation(() => clock)
    resetSlowPairsLoaded()
    stored = undefined
    vi.spyOn(Storage, "get").mockImplementation(async () => stored)
    vi.spyOn(Storage, "set").mockResolvedValue(true)
    vi.spyOn(Storage, "update").mockImplementation(async (_key, updater) => {
      stored = updater(stored) as Record<string, boolean>
      return true
    })
    // Each call takes msPerChar per character, one call at a time: a call
    // given while another is translated waits for it.
    let busyUntil = 0
    translate = vi.fn(async (text: string) => {
      busyUntil = Math.max(clock, busyUntil) + text.length * msPerChar
      const finish = busyUntil
      // Returned one at a time, each in a task of its own, as a browser does.
      await new Promise((resolve) => setTimeout(resolve))
      clock = Math.max(clock, finish)
      return `訳:${text}`
    })
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => ({ translate, destroy: () => {} }),
    })
  })

  afterEach(() => {
    releaseTranslators()
    slowPairs.clear()
    resetSlowPairsLoaded()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const paragraphs = (count: number, length: number) =>
    Array.from({ length: count }, (_, i) => {
      const text = `${i} ${"word ".repeat(length / 5)}`.trim()
      return { kind: "paragraph" as const, text }
    })

  const runBlocks = (blocks: { kind: "paragraph"; text: string }[]) =>
    chromeTranslatorBackend.run(
      { text: blocks.map((b) => b.text).join("\n"), blocks },
      { signal, ctx },
    )

  it("HC-T-35: 正常系: 1文字あたりの時間が長い翻訳器を遅いと判定する", async () => {
    msPerChar = SLOW_MS_PER_CHAR * 3
    await runBlocks(paragraphs(3, 100))
    expect(slowPairs.get("en>ja")).toBe(true)
  })

  it("HC-T-36: 正常系: 速い翻訳器は、段落が多くても遅いと判定しない", async () => {
    msPerChar = SLOW_MS_PER_CHAR / 10
    await runBlocks(paragraphs(15, 100))
    expect(slowPairs.get("en>ja")).toBe(false)
  })

  const styled = [
    { text: "Important", bold: true },
    { text: ": see the " },
    { text: "docs", link: true },
  ]
  const runStyled = async () => {
    const text = spansText(styled)
    const output = await chromeTranslatorBackend.run(
      { text, blocks: [{ kind: "paragraph", text, spans: styled }] },
      { signal, ctx },
    )
    return output.blocks[0]
  }
  const given = () => translate.mock.calls.map(([text]) => text)

  it("HC-T-38: 正常系: 遅い翻訳器では、リンクの記号を付けずに訳す", async () => {
    slowPairs.set("en>ja", true)
    translate.mockImplementation(async () => "**重要**: 文書を参照")
    const block = await runStyled()
    expect(given()).toEqual(["**Important**: see the docs"])
    expect(block.spans).toEqual([
      { text: "重要", bold: true },
      { text: ": 文書を参照" },
    ])
  })

  it("HC-T-39: 異常系: 再試行の途中で遅いと分かったら、残りのリンクの記号を付けた再試行を飛ばす", async () => {
    msPerChar = SLOW_MS_PER_CHAR * 20
    translate.mockImplementation(async (text: string) => {
      clock += text.length * msPerChar
      // The first attempt loses the marks of the link.
      return text.includes("[")
        ? "**重要**: 文書]を参照"
        : "**重要**: 文書を参照"
    })
    const block = await runStyled()
    // The first call is not measured: it has a fixed cost. The speed is
    // known from the second.
    expect(given()).toEqual([
      "**Important**: see the [docs]",
      "<b>Important</b>: see the <a>docs</a>",
      "**Important**: see the docs",
    ])
    expect(block.spans).toEqual([
      { text: "重要", bold: true },
      { text: ": 文書を参照" },
    ])
  })

  it("HC-T-40: 正常系: 遅い翻訳器でも、リンクのない段落は書式を保つ", async () => {
    slowPairs.set("en>ja", true)
    translate.mockImplementation(async () => "**重要**: 実行する")
    const spans = [{ text: "Important", bold: true }, { text: ": run it" }]
    const text = spansText(spans)
    const output = await chromeTranslatorBackend.run(
      { text, blocks: [{ kind: "paragraph", text, spans }] },
      { signal, ctx },
    )
    expect(given()).toEqual(["**Important**: run it"])
    expect(output.blocks[0].spans).toEqual([
      { text: "重要", bold: true },
      { text: ": 実行する" },
    ])
  })

  it("HC-T-44: 正常系: 遅いと判定したら、言語の組ごとに保存する", async () => {
    msPerChar = SLOW_MS_PER_CHAR * 3
    stored = { "de>ja": false }
    await runBlocks(paragraphs(3, 100))
    // The judgement of another pair, e.g. saved by another page, is kept.
    expect(stored).toEqual({ "de>ja": false, "en>ja": true })
  })

  it("HC-T-45: 正常系: 保存した判定を読み込み、最初からリンクの記号を付けずに訳す", async () => {
    stored = { "en>ja": true }
    translate.mockImplementation(async () => "**重要**: 文書を参照")
    await runStyled()
    expect(given()).toEqual(["**Important**: see the docs"])
  })

  it("HC-T-46: 正常系: 速さが分かるまでは1段落ずつ訳し、遅ければ残りはリンクなしで訳す", async () => {
    msPerChar = SLOW_MS_PER_CHAR * 20
    translate.mockImplementation(async (text: string) => {
      clock += text.length * msPerChar
      return text.includes("[")
        ? "**重要**: [文書]を参照"
        : "**重要**: 文書を参照"
    })
    const text = spansText(styled)
    const block = { kind: "listItem" as const, text, spans: styled }
    await chromeTranslatorBackend.run(
      { text: [text, text, text].join("\n"), blocks: [block, block, block] },
      { signal, ctx },
    )
    // The first block is not measured: it has a fixed cost. The speed is
    // known from the second.
    expect(given()).toEqual([
      "**Important**: see the [docs]",
      "**Important**: see the [docs]",
      "**Important**: see the docs",
    ])
  })

  it("HC-T-47: 正常系: 速さが分かってからは、残りの段落をまとめて渡す", async () => {
    msPerChar = SLOW_MS_PER_CHAR / 10
    let inProgress = 0
    let most = 0
    translate.mockImplementation(async (text: string) => {
      inProgress++
      most = Math.max(most, inProgress)
      clock += text.length * msPerChar
      await Promise.resolve()
      inProgress--
      return `訳:${text}`
    })
    await runBlocks(paragraphs(6, 100))
    expect(slowPairs.get("en>ja")).toBe(false)
    expect(most).toBeGreaterThan(1)
  })

  const runPartial = (blocks: { kind: "paragraph"; text: string }[]) => {
    const partials: string[][] = []
    const run = chromeTranslatorBackend.run(
      { text: blocks.map((b) => b.text).join("\n"), blocks },
      {
        signal,
        ctx,
        onPartial: (output) => partials.push(output.blocks.map((b) => b.text)),
      },
    )
    return { run, partials }
  }

  it("HC-T-48: 正常系: 遅い翻訳器では、先頭から訳せた段落を順に知らせる", async () => {
    stored = { "en>ja": true }
    msPerChar = SLOW_MS_PER_CHAR * 3
    const blocks = paragraphs(4, 100)
    const { run, partials } = runPartial(blocks)
    const output = await run
    // The last is not partial: it is the result.
    expect(partials).toEqual([
      [`訳:${blocks[0].text}`],
      [`訳:${blocks[0].text}`, `訳:${blocks[1].text}`],
      [`訳:${blocks[0].text}`, `訳:${blocks[1].text}`, `訳:${blocks[2].text}`],
    ])
    expect(output.blocks).toHaveLength(4)
  })

  it("HC-T-49: 正常系: 後の段落が先に訳せても、先頭から続く段落だけを知らせる", async () => {
    stored = { "en>ja": true }
    msPerChar = SLOW_MS_PER_CHAR * 3
    const blocks = paragraphs(3, 100)
    // The second is returned first, then the first, then the third.
    const order = [1, 0, 2]
    const waiting = new Map<string, () => void>()
    translate.mockImplementation(
      (text: string) =>
        new Promise<string>((resolve) => {
          waiting.set(text, () => {
            clock += text.length * msPerChar
            resolve(`訳:${text}`)
          })
        }),
    )
    const { run, partials } = runPartial(blocks)
    for (const i of order) {
      await vi.waitFor(() => expect(waiting.has(blocks[i].text)).toBe(true))
      waiting.get(blocks[i].text)!()
      await new Promise((r) => setTimeout(r))
      if (i === 1) expect(partials).toEqual([])
    }
    await run
    expect(partials).toEqual([[`訳:${blocks[0].text}`, `訳:${blocks[1].text}`]])
  })

  it("HC-T-50: 正常系: 速い翻訳器では、途中の段落を知らせない", async () => {
    msPerChar = SLOW_MS_PER_CHAR / 10
    const { run, partials } = runPartial(paragraphs(6, 100))
    await run
    expect(partials).toEqual([])
  })

  it("HC-T-51: 異常系: そのまま返った段落は、途中でも知らせない", async () => {
    stored = { "en>ja": true }
    translate.mockImplementation(async (text: string) => text)
    const { run, partials } = runPartial(paragraphs(3, 100))
    await expect(run).rejects.toMatchObject({ kind: "unsupported" })
    expect(partials).toEqual([])
  })

  it("HC-T-52: 境界値: 最初の呼び出しが遅くても、それだけでは遅いと判定しない", async () => {
    // A translator just created, e.g. on Chrome, takes a while for its first
    // text, however short.
    translate.mockImplementation(async (text: string) => {
      clock += 400
      return `訳:${text}`
    })
    await runBlocks([{ kind: "paragraph", text: "Hello" }])
    expect(slowPairs.has("en>ja")).toBe(false)
  })

  it("HC-T-53: 異常系: 先頭の短い段落がそのまま返ったら、途中でも知らせない", async () => {
    stored = { "en>ja": true }
    msPerChar = SLOW_MS_PER_CHAR * 3
    const blocks = [
      { kind: "paragraph" as const, text: "Halló heimur" },
      ...paragraphs(2, 100),
    ]
    translate.mockImplementation(async (text: string) => {
      clock += text.length * msPerChar
      await new Promise((resolve) => setTimeout(resolve))
      return text.startsWith("Halló") ? text : `訳:${text}`
    })
    const { run, partials } = runPartial(blocks)
    await run
    expect(partials).toEqual([["Halló heimur", `訳:${blocks[1].text}`]])
  })

  it("HC-T-58: 境界値: 短い段落が多くても、1回ごとの固定の時間では遅いと判定しない", async () => {
    // e.g. a list on Chrome: about 25 ms a call, whatever its length.
    translate.mockImplementation(async (text: string) => {
      clock += 25
      return `訳:${text}`
    })
    const items = Array.from({ length: 15 }, (_, i) => ({
      kind: "paragraph" as const,
      text: `Item ${i} x`,
    }))
    await runBlocks(items)
    expect(slowPairs.get("en>ja")).not.toBe(true)
  })

  it("HC-T-59: 異常系: 判定の読み込みが失敗したら、次の段落の束で読み直す", async () => {
    const get = vi
      .spyOn(Storage, "get")
      .mockRejectedValueOnce(new Error("busy"))
      .mockResolvedValue({ "en>ja": true })
    await runBlocks(paragraphs(1, 100))
    await runBlocks(paragraphs(1, 100))
    expect(get).toHaveBeenCalledTimes(2)
    expect(slowPairs.get("en>ja")).toBe(true)
  })

  it("HC-T-37: 境界値: 短いテキストだけでは、速さを判定しない", async () => {
    msPerChar = SLOW_MS_PER_CHAR * 3
    await runBlocks([{ kind: "paragraph", text: "Hello" }])
    expect(clock).toBeLessThan(SLOW_MIN_MS)
    expect(slowPairs.has("en>ja")).toBe(false)
  })
})

describe("cancelled loads", () => {
  const ctx = { targetLanguage: "ja" }
  let created: number
  let destroyed: number

  beforeEach(() => {
    // A slow translator, which keeps translating a cancelled call.
    slowPairs.set("en>ja", true)
    vi.spyOn(console, "info").mockImplementation(() => {})
    vi.spyOn(language, "detectLanguageCandidates").mockResolvedValue([
      { language: "en", source: "pageLang" },
    ])
    created = 0
    destroyed = 0
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => {
        created++
        // A call returns only when it is told to, or rejects on the abort.
        return {
          translate: (text: string, { signal }: { signal: AbortSignal }) =>
            new Promise<string>((resolve, reject) => {
              pending.push(() => resolve(`訳:${text}`))
              signal.addEventListener("abort", () => reject(signal.reason))
            }),
          destroy: () => {
            destroyed++
          },
        }
      },
    })
  })

  afterEach(() => {
    releaseTranslators()
    slowPairs.clear()
    pending = []
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  let pending: (() => void)[] = []
  const flush = () => new Promise((r) => setTimeout(r, 0))
  const load = (signal: AbortSignal, text = "Good morning, everyone") =>
    chromeTranslatorBackend.run({ text }, { signal, ctx })

  it("HC-T-41: 正常系: 呼び出しの途中で中断したら翻訳器を破棄し、次の読み込みで作り直す", async () => {
    const first = new AbortController()
    const cancelled = load(first.signal).catch((e) => e)
    await flush()
    first.abort()
    expect(await cancelled).toBeInstanceOf(DOMException)
    expect(destroyed).toBe(1)

    const second = load(new AbortController().signal)
    await flush()
    pending.forEach((resolve) => resolve())
    expect((await second).text).toBe("訳:Good morning, everyone")
    expect(created).toBe(2)
  })

  it("HC-T-42: 異常系: 別の読み込みが使っている翻訳器は、中断しても破棄しない", async () => {
    const first = new AbortController()
    const cancelled = load(first.signal).catch((e) => e)
    const other = load(new AbortController().signal, "See you tomorrow")
    await flush()
    first.abort()
    await cancelled
    expect(destroyed).toBe(0)

    pending.forEach((resolve) => resolve())
    expect((await other).text).toBe("訳:See you tomorrow")
  })

  it("HC-T-54: 異常系: 翻訳器を取得してまだ呼んでいない読み込みがあれば、中断しても破棄しない", async () => {
    const first = new AbortController()
    const cancelled = load(first.signal).catch((e) => e)
    await flush()
    // The second gets the translator, and waits for the storage.
    let loaded: (value: undefined) => void = () => {}
    resetSlowPairsLoaded()
    vi.spyOn(Storage, "get").mockReturnValue(
      new Promise((resolve) => (loaded = resolve)),
    )
    const second = load(new AbortController().signal, "See you tomorrow")
    await flush()
    first.abort()
    await cancelled
    expect(destroyed).toBe(0)

    loaded(undefined)
    await flush()
    pending.forEach((resolve) => resolve())
    expect((await second).text).toBe("訳:See you tomorrow")
  })

  it("HC-T-55: 正常系: 中断の待ち受けは、読み込みごとに1つだけ登録する", async () => {
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => ({
        translate: async (text: string) => `訳:${text}`,
        destroy: () => {},
      }),
    })
    const controller = new AbortController()
    // On the signal of the load, linked to the one given.
    const add = vi.spyOn(AbortSignal.prototype, "addEventListener")
    const remove = vi.spyOn(AbortSignal.prototype, "removeEventListener")
    const text = ["One fine day", "Two fine days", "Three fine days"].join("\n")
    await load(controller.signal, text)
    expect(add.mock.calls.filter(([type]) => type === "abort")).toHaveLength(1)
    // Released at the end of the load.
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it("HC-T-56: 正常系: 速い翻訳器は、中断しても破棄しない", async () => {
    // A fast one stops on the signal: creating it again would cost more.
    slowPairs.set("en>ja", false)
    const first = new AbortController()
    const cancelled = load(first.signal).catch((e) => e)
    await flush()
    first.abort()
    await cancelled
    expect(destroyed).toBe(0)
  })

  it("HC-T-57: 異常系: 1つの呼び出しが失敗したら、残りの呼び出しを中断して翻訳器を破棄する", async () => {
    const aborted: string[] = []
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => {
        created++
        return {
          translate: (text: string, { signal }: { signal: AbortSignal }) =>
            new Promise<string>((resolve, reject) => {
              if (text.startsWith("Two")) {
                reject(new Error("broken"))
                return
              }
              pending.push(() => resolve(`訳:${text}`))
              signal.addEventListener("abort", () => {
                aborted.push(text)
                reject(signal.reason)
              })
            }),
          destroy: () => {
            destroyed++
          },
        }
      },
    })
    const text = ["One fine day", "Two fine days", "Three fine days"].join("\n")
    await expect(load(new AbortController().signal, text)).rejects.toThrow(
      "broken",
    )
    expect(aborted).toEqual(["One fine day", "Three fine days"])
    expect(destroyed).toBe(1)
  })

  it("HC-T-43: 境界値: 呼び出しが終わった後の中断では、翻訳器を破棄しない", async () => {
    const controller = new AbortController()
    const done = load(controller.signal)
    await flush()
    pending.forEach((resolve) => resolve())
    await done
    controller.abort()
    expect(destroyed).toBe(0)

    pending = []
    const next = load(new AbortController().signal)
    await flush()
    pending.forEach((resolve) => resolve())
    await next
    expect(created).toBe(1)
  })
})

describe("replaceClauseDashes", () => {
  it.each(["a—b", "a — b", "a – b", "a - b", "a -- b", "a--b"])(
    "HC-T-24: 正常系: 節の間のダッシュを置き換える: %s",
    (text) => {
      expect(replaceClauseDashes(text)).toBe("a, b")
    },
  )

  it.each([
    "pages 10–20",
    "1990—2000",
    "5 - 3 = 2",
    "well-known",
    "git push --force",
    "— John Smith",
  ])("HC-T-25: 境界値: 節の間でないものは変えない: %s", (text) => {
    expect(replaceClauseDashes(text)).toBe(text)
  })
})

describe("translator instances", () => {
  let destroyed: string[]

  beforeEach(() => {
    destroyed = []
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: vi.fn(async ({ sourceLanguage, targetLanguage }) => ({
        translate: async (text: string) => text,
        destroy: () => destroyed.push(`${sourceLanguage}>${targetLanguage}`),
      })),
    })
  })

  afterEach(() => {
    releaseTranslators()
    vi.unstubAllGlobals()
  })

  const flush = () => new Promise((r) => setTimeout(r, 0))

  it("HC-T-07: releases the least recently used pair beyond the limit", async () => {
    const sources = ["en", "fr", "de", "es"].slice(0, MAX_TRANSLATORS + 1)
    await getTranslator("en", "ja")
    for (const source of sources.slice(1, -1)) await getTranslator(source, "ja")
    // Using "en" again makes "fr" the least recently used.
    await getTranslator("en", "ja")
    await getTranslator(sources[sources.length - 1], "ja")
    await flush()
    expect(destroyed).toEqual(["fr>ja"])
  })

  it("HC-T-08: releases every translator when the page goes away", async () => {
    await getTranslator("en", "ja")
    await getTranslator("fr", "ja")
    window.dispatchEvent(new Event("pagehide"))
    await flush()
    expect(destroyed.sort()).toEqual(["en>ja", "fr>ja"])
  })
})
