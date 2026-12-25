import { describe, it, expect, vi, afterEach } from "vitest"
import { renderHook } from "@testing-library/react"
import { OPEN_MODE } from "@/const"

const getFontCSS = vi.fn((_: Element) => ({
  fontFamily: '"Noto Sans JP", sans-serif',
  fontSize: "16px",
}))
vi.mock("@/services/textStyle/fontStyle", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getFontCSS: (el: Element) => getFontCSS(el),
}))

import { useTextStyleLabel } from "../useTextStyleLabel"

const textStyle = {
  id: "s",
  title: "Get Styles",
  openMode: OPEN_MODE.GET_TEXT_STYLES,
}
const copy = { id: "c", title: "Copy", openMode: OPEN_MODE.COPY }

describe("useTextStyleLabel", () => {
  afterEach(() => {
    getFontCSS.mockClear()
    document.body.replaceChildren()
  })

  const target = () => {
    const p = document.createElement("p")
    document.body.append(p)
    return p
  }

  it("TSL-01: 正常系: 選択した要素のフォント名とサイズを返す", () => {
    const { result } = renderHook(() =>
      useTextStyleLabel(textStyle as never, target(), true),
    )
    expect(result.current).toBe("Noto Sans JP · 16px")
  })

  it("TSL-02: 正常系: ほかのコマンドではスタイルを読まず null を返す", () => {
    const { result } = renderHook(() =>
      useTextStyleLabel(copy as never, target(), true),
    )
    expect(result.current).toBeNull()
    expect(getFontCSS).not.toHaveBeenCalled()
  })

  it("TSL-03: 異常系: 無効なとき・要素がないときは null を返す", () => {
    const disabled = renderHook(() =>
      useTextStyleLabel(textStyle as never, target(), false),
    )
    expect(disabled.result.current).toBeNull()
    const noTarget = renderHook(() =>
      useTextStyleLabel(textStyle as never, null, true),
    )
    expect(noTarget.result.current).toBeNull()
  })

  it("TSL-04: 異常系: 読み取りに失敗したらタイトルのまま (null) にする", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    getFontCSS.mockImplementationOnce(() => {
      throw new Error("canvas")
    })
    const { result } = renderHook(() =>
      useTextStyleLabel(textStyle as never, target(), true),
    )
    expect(result.current).toBeNull()
  })
})
