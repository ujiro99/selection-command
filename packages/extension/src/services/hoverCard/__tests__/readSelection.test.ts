import { describe, it, expect, vi, afterEach } from "vitest"

const styles: FontCSS = {
  fontFamily: "Inter",
  fontWeight: "400",
  fontStyle: "normal",
  fontSize: "16px",
  color: "rgb(0, 0, 0)",
  lineHeight: "24px",
  letterSpacing: "normal",
}

// The active font is found by drawing on a canvas, which jsdom lacks.
const getFontCSS = vi.fn((_: Element) => styles)
vi.mock("@/services/textStyle/fontStyle", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getFontCSS: (el: Element) => getFontCSS(el),
}))

import { readSelection } from "../selectionBlocks"

/** Selects the text of the element with the id. */
function selectText(id: string) {
  const text = document.getElementById(id)!.firstChild!
  const range = document.createRange()
  range.selectNodeContents(text)
  const s = document.getSelection()!
  s.removeAllRanges()
  s.addRange(range)
}

describe("readSelection", () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges()
    document.body.replaceChildren()
    getFontCSS.mockClear()
  })

  it("RS-01: 正常系: テキストスタイルのプロバイダーなら、選択した要素のスタイルを読む", () => {
    document.body.innerHTML = "<p id='p'>Hello</p>"
    selectText("p")
    const selection = readSelection("Hello", "textStyle")
    expect(selection.textStyle).toEqual(styles)
    expect(getFontCSS).toHaveBeenCalledWith(document.getElementById("p"))
  })

  it("RS-02: 正常系: ほかのプロバイダーではスタイルを読まない", () => {
    document.body.innerHTML = "<p id='p'>Hello</p>"
    selectText("p")
    expect(readSelection("Hello", "translate")).not.toHaveProperty("textStyle")
    expect(readSelection("Hello")).not.toHaveProperty("textStyle")
    expect(getFontCSS).not.toHaveBeenCalled()
  })

  it("RS-03: 異常系: 選択がなければスタイルは undefined にする", () => {
    expect(readSelection("Hello", "textStyle").textStyle).toBeUndefined()
    expect(getFontCSS).not.toHaveBeenCalled()
  })
})
