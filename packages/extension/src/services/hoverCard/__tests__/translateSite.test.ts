import { describe, it, expect } from "vitest"
import { googleTranslateUrl, TRANSLATE_SITE_MAX_LENGTH } from "../translateSite"
import { TRANSLATE_MAX_LENGTH } from "../providers/translateTypes"
import { translateProvider } from "../providers/translate"
import { translateSiteBackend } from "../backends/translateSite"

describe("googleTranslateUrl", () => {
  const params = (url: string) => new URL(url).searchParams

  it("HC-TS-01: translates the text into the language", () => {
    const url = googleTranslateUrl("Bonjour le monde", "pt-BR")
    expect(url.startsWith("https://translate.google.com/?")).toBe(true)
    expect(params(url).get("sl")).toBe("auto")
    expect(params(url).get("tl")).toBe("pt")
    expect(params(url).get("text")).toBe("Bonjour le monde")
    expect(params(url).get("op")).toBe("translate")
  })

  it("HC-TS-02: uses Google's codes for Chinese", () => {
    expect(params(googleTranslateUrl("a", "zh-CN")).get("tl")).toBe("zh-CN")
    expect(params(googleTranslateUrl("a", "zh-TW")).get("tl")).toBe("zh-TW")
  })

  it("HC-TS-03: encodes special characters in the text", () => {
    const text = "a&b=c #d"
    expect(params(googleTranslateUrl(text, "ja")).get("text")).toBe(text)
  })
})

describe("translateSiteBackend", () => {
  it("HC-TS-04: returns a link to the site for the target language", async () => {
    const output = await translateSiteBackend.run(
      { text: "Hola" },
      {
        signal: new AbortController().signal,
        ctx: { targetLanguage: "fr" },
      },
    )
    expect(output.targetLanguage).toBe("fr")
    expect(new URL(output.siteUrl).searchParams.get("tl")).toBe("fr")
  })

  it("HC-TS-05: runs only after the translator cannot translate", () => {
    expect(translateSiteBackend.runsAfter).toEqual([
      "unavailable",
      "unsupported",
      "tooLong",
    ])
  })

  const run = (text: string) =>
    translateSiteBackend.run(
      { text },
      { signal: new AbortController().signal, ctx: { targetLanguage: "ja" } },
    )

  it("HC-TS-06: says that the text is too long to translate on-device", async () => {
    expect((await run("a".repeat(TRANSLATE_MAX_LENGTH))).reason).toBeUndefined()
    expect((await run("a".repeat(TRANSLATE_MAX_LENGTH + 1))).reason).toBe(
      "tooLong",
    )
  })

  it("HC-TS-07: is too long beyond what the site accepts", async () => {
    await expect(
      run("a".repeat(TRANSLATE_SITE_MAX_LENGTH + 1)),
    ).rejects.toMatchObject({ kind: "tooLong" })
  })
})

describe("translateProvider", () => {
  it("HC-TS-08: matches long text, so that the card says why it is not translated", () => {
    const text = "a ".repeat(TRANSLATE_MAX_LENGTH)
    expect(translateProvider.match(text, { targetLanguage: "ja" })).toEqual({
      text: text.trim(),
    })
    expect(translateProvider.match("  ", { targetLanguage: "ja" })).toBeNull()
  })
})
