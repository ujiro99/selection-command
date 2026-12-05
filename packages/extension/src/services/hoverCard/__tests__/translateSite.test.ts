import { describe, it, expect } from "vitest"
import { googleTranslateUrl } from "../translateSite"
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
    ])
  })
})
