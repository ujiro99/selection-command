import { describe, it, expect } from "vitest"
import { resolveHoverCardProvider } from ".."

describe("resolveHoverCardProvider", () => {
  const ctx = { uiLanguage: "ja", pageLang: "en" }

  it("HC-R-01: looks up a single word in the dictionary", () => {
    expect(
      resolveHoverCardProvider("translate", "running", ctx)?.provider.id,
    ).toBe("dictionary")
  })

  it("HC-R-02: translates more than one word", () => {
    expect(
      resolveHoverCardProvider("translate", "running fast", ctx)?.provider.id,
    ).toBe("translate")
  })

  it("HC-R-03: returns null when no provider applies", () => {
    expect(resolveHoverCardProvider("translate", "   ", ctx)).toBeNull()
  })
})
