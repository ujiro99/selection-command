import { describe, it, expect, vi } from "vitest"
import { isValidElement } from "react"

vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {},
  sendEvent: vi.fn(),
}))

import { loadHoverCard, hoverCardMessages } from ".."
import { textStyleProvider } from "../providers/textStyle"

const styles: FontCSS = {
  fontFamily: "Inter",
  fontWeight: "400",
  fontStyle: "normal",
  fontSize: "16px",
  color: "rgb(0, 0, 0)",
  lineHeight: "24px",
  letterSpacing: "normal",
}

const option = { provider: "textStyle" as const }

describe("textStyleProvider", () => {
  it("HC-TS-01: 正常系: ページで読んだスタイルをそのまま使う", () => {
    expect(
      textStyleProvider.match("Hello", {
        targetLanguage: "ja",
        textStyle: styles,
      }),
    ).toBe(styles)
  })

  it("HC-TS-02: 異常系: スタイルがなければ当てはまらない", () => {
    expect(textStyleProvider.match("Hello", { targetLanguage: "ja" })).toBe(
      null,
    )
  })

  it("HC-TS-03: 正常系: 読み込むと結果を描画する", async () => {
    const node = await loadHoverCard(option, "Hello", {
      signal: new AbortController().signal,
      ctx: { targetLanguage: "ja", textStyle: styles },
    })
    expect(isValidElement(node)).toBe(true)
  })

  it("HC-TS-04: 異常系: スタイルがなければ null を返し、空のメッセージにする", async () => {
    const node = await loadHoverCard(option, "Hello", {
      signal: new AbortController().signal,
      ctx: { targetLanguage: "ja" },
    })
    expect(node).toBeNull()
    expect(hoverCardMessages("textStyle").empty).toBe(
      "HoverCard_textStyle_empty",
    )
  })

  it("HC-TS-05: 正常系: スタイルが違えばキャッシュも分ける", () => {
    const ctx = { targetLanguage: "ja" }
    expect(textStyleProvider.cacheKey(styles, ctx)).not.toBe(
      textStyleProvider.cacheKey({ ...styles, fontSize: "20px" }, ctx),
    )
  })
})
