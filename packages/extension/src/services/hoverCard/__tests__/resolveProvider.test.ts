import { describe, it, expect } from "vitest"
import { resolveHoverCardProvider, resolveTargetLanguage } from ".."

describe("resolveHoverCardProvider", () => {
  const ctx = { targetLanguage: "ja", pageLang: "en" }
  const translate = { provider: "translate" as const }

  it("HC-R-01: looks up a single word in the dictionary", () => {
    expect(
      resolveHoverCardProvider(translate, "running", ctx)?.provider.id,
    ).toBe("dictionary")
  })

  it("HC-R-02: translates more than one word", () => {
    expect(
      resolveHoverCardProvider(translate, "running fast", ctx)?.provider.id,
    ).toBe("translate")
  })

  it("HC-R-03: returns null when no provider applies", () => {
    expect(resolveHoverCardProvider(translate, "   ", ctx)).toBeNull()
  })

  it("HC-R-04: translates a single word when wordLookup is off", () => {
    expect(
      resolveHoverCardProvider(
        { ...translate, wordLookup: false },
        "running",
        ctx,
      )?.provider.id,
    ).toBe("translate")
  })

  it("HC-R-05: looks up a single word when wordLookup is on", () => {
    expect(
      resolveHoverCardProvider(
        { ...translate, wordLookup: true },
        "running",
        ctx,
      )?.provider.id,
    ).toBe("dictionary")
  })
})

describe("resolveTargetLanguage", () => {
  // chrome.i18n.getUILanguage is mocked to return "en".
  it("HC-R-06: follows the UI language when not set", () => {
    expect(resolveTargetLanguage({ provider: "translate" })).toBe("en")
  })

  it("HC-R-07: follows the UI language for the system setting", () => {
    expect(
      resolveTargetLanguage({
        provider: "translate",
        targetLanguage: "system",
      }),
    ).toBe("en")
  })

  it("HC-R-08: uses the language set in the command", () => {
    expect(
      resolveTargetLanguage({ provider: "translate", targetLanguage: "fr" }),
    ).toBe("fr")
  })
})
