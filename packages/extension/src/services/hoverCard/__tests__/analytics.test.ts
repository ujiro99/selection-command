import { describe, it, expect, vi, beforeEach } from "vitest"

const sendEvent = vi.fn()
vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {
    HOVER_CARD_RESULT: "hover_card_result",
    HOVER_CARD_ACTION: "hover_card_action",
  },
  sendEvent: (...args: unknown[]) => sendEvent(...args),
}))

const runWithFallback = vi.fn()
vi.mock("../runWithFallback", () => ({
  runWithFallback: (...args: unknown[]) => runWithFallback(...args),
}))

import { loadHoverCard, HoverCardError } from ".."
import { reportHoverCardAction, __test } from "../analytics"

const { summarizeAttempts } = __test

const ctx = { targetLanguage: "ja", pageLang: "fr" }
const opts = () => ({ signal: new AbortController().signal, ctx })

describe("summarizeAttempts", () => {
  it("HC-A-01: lists the backends tried and their outcomes", () => {
    expect(
      summarizeAttempts([
        {
          backendId: "chromeTranslator",
          outcome: "failed",
          error: "unsupported",
        },
        { backendId: "translateSite", outcome: "succeeded" },
      ]),
    ).toBe("chromeTranslator:unsupported>translateSite:ok")
    expect(
      summarizeAttempts([
        { backendId: "chromeTranslator", outcome: "skipped" },
      ]),
    ).toBe("chromeTranslator:skip")
  })

  it("HC-A-02: keeps the value within GA4's 100 characters", () => {
    const attempts = Array.from({ length: 20 }, () => ({
      backendId: "chromeTranslator",
      outcome: "skipped" as const,
    }))
    expect(summarizeAttempts(attempts).length).toBe(100)
  })
})

describe("hover card result reporting", () => {
  beforeEach(() => {
    sendEvent.mockReset()
    runWithFallback.mockReset()
  })

  it("HC-A-03: reports the backend, never the text or its languages", async () => {
    runWithFallback.mockImplementation(async (_b, _i, o) => {
      o.ctx.onProgress?.(0.5)
      return {
        output: {
          text: "こんにちは",
          sourceLanguage: "fr",
          targetLanguage: "ja",
        },
        backendId: "chromeTranslator",
        attempts: [{ backendId: "chromeTranslator", outcome: "succeeded" }],
      }
    })
    await loadHoverCard(
      { provider: "translate" },
      "Bonjour tout le monde",
      opts(),
    )

    expect(sendEvent).toHaveBeenCalledTimes(1)
    const [name, params] = sendEvent.mock.calls[0]
    expect(name).toBe("hover_card_result")
    expect(params).toMatchObject({
      provider: "translate",
      backend: "chromeTranslator",
      result: "success",
      attempts: "chromeTranslator:ok",
      downloaded: "true",
    })
    expect(params).not.toHaveProperty("source_language")
    expect(params).not.toHaveProperty("target_language")
    expect(params).not.toHaveProperty("surface")
    expect(JSON.stringify(params)).not.toMatch(/Bonjour|こんにちは/)
  })

  it("HC-A-04: reports the error kind", async () => {
    runWithFallback.mockRejectedValue(
      Object.assign(
        new HoverCardError("unsupported", "x", { sourceLanguage: "is" }),
        {
          attempts: [
            {
              backendId: "chromeTranslator",
              outcome: "failed",
              error: "unsupported",
            },
          ],
        },
      ),
    )
    await expect(
      loadHoverCard({ provider: "translate" }, "Góðan daginn vinur", opts()),
    ).rejects.toThrow()

    expect(sendEvent.mock.calls[0][1]).toMatchObject({
      backend: "",
      result: "unsupported",
      downloaded: "false",
    })
  })

  it("HC-A-05: does not report a cancelled load", async () => {
    runWithFallback.mockRejectedValue(new DOMException("", "AbortError"))
    await expect(
      loadHoverCard({ provider: "translate" }, "Ein anderer Satz hier", opts()),
    ).rejects.toThrow()
    expect(sendEvent).not.toHaveBeenCalled()
  })

  it("HC-A-06: does not report a cached result again", async () => {
    runWithFallback.mockResolvedValue({
      output: { text: "x", sourceLanguage: "de", targetLanguage: "ja" },
      backendId: "chromeTranslator",
      attempts: [],
    })
    const text = "Noch ein ganz anderer Satz"
    await loadHoverCard({ provider: "translate" }, text, opts())
    await loadHoverCard({ provider: "translate" }, text, opts())
    expect(sendEvent).toHaveBeenCalledTimes(1)
  })

  it("HC-A-07: reports an action", () => {
    reportHoverCardAction("translate_site")
    expect(sendEvent).toHaveBeenCalledWith("hover_card_action", {
      event_label: "translate_site",
    })
  })
})
