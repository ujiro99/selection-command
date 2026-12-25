import { describe, it, expect, afterEach, vi } from "vitest"
import {
  fontPropertyName,
  getFontCSS,
  summarizeFontCSS,
  toCssText,
} from "../fontStyle"
import { getSelectionElement } from "@/services/dom"

const styles: FontCSS = {
  fontFamily: '"Noto Sans JP"',
  fontWeight: "400",
  fontStyle: "normal",
  fontSize: "16px",
  color: "rgb(0, 0, 0)",
  lineHeight: "24px",
  letterSpacing: "normal",
}

describe("summarizeFontCSS", () => {
  it("TS-01: 正常系: 最初のフォント名を引用符なしで、サイズと並べる", () => {
    expect(summarizeFontCSS(styles)).toBe("Noto Sans JP · 16px")
  })

  it("TS-02: 正常系: 使われているフォントが分からず並びのままなら、先頭だけを出す", () => {
    expect(
      summarizeFontCSS({ ...styles, fontFamily: "'Inter', Arial, sans-serif" }),
    ).toBe("Inter · 16px")
  })

  it("TS-02-a: 境界値: 引用符の中のカンマではフォント名を分けない", () => {
    expect(
      summarizeFontCSS({ ...styles, fontFamily: '"Calibri,Bold", Arial' }),
    ).toBe("Calibri,Bold · 16px")
  })

  it("TS-03: 境界値: サイズが空ならフォント名だけを出す", () => {
    expect(summarizeFontCSS({ ...styles, fontSize: "" })).toBe("Noto Sans JP")
  })
})

describe("toCssText", () => {
  it("TS-04: 正常系: CSS のプロパティ名で、1行に1つずつ並べる", () => {
    expect(toCssText(styles)).toBe(
      [
        'font-family: "Noto Sans JP";',
        "font-weight: 400;",
        "font-style: normal;",
        "font-size: 16px;",
        "color: rgb(0, 0, 0);",
        "line-height: 24px;",
        "letter-spacing: normal;",
      ].join("\n"),
    )
  })
})

describe("fontPropertyName", () => {
  it("TS-05: 正常系: 単語に分けて先頭を大文字にする", () => {
    expect(fontPropertyName("letterSpacing")).toBe("Letter Spacing")
    expect(fontPropertyName("color")).toBe("Color")
  })
})

describe("getSelectionElement", () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges()
    document.body.replaceChildren()
  })

  it("TS-06: 正常系: 選択の始まりの親要素を返す", () => {
    document.body.innerHTML = "<p>Hello <b id='b'>bold</b> world</p>"
    const text = document.getElementById("b")!.firstChild!
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 4)
    document.getSelection()!.addRange(range)
    expect(getSelectionElement()).toBe(document.getElementById("b"))
  })

  it("TS-07: 正常系: テキスト欄にフォーカスがあれば、その欄を返す", () => {
    document.body.innerHTML = "<textarea id='t'>Hello</textarea>"
    const textarea = document.getElementById("t") as HTMLTextAreaElement
    textarea.focus()
    expect(getSelectionElement()).toBe(textarea)
  })

  it("TS-08: 異常系: 選択がなければ null を返す", () => {
    expect(getSelectionElement()).toBeNull()
  })

  it.each([
    // e.g. a text field that lost the focus to a menu item.
    [
      "TS-10: 境界値: 要素の子の間から始まる選択では、始まりの直後の子要素を返す",
      1,
      "t",
    ],
    ["TS-11: 境界値: 直後に子要素がなければ、その要素を返す", 2, "wrap"],
  ])("%s", (_, offset, id) => {
    document.body.innerHTML =
      "<div id='wrap'><p>before</p><textarea id='t'>Hello</textarea></div>"
    const wrap = document.getElementById("wrap")!
    const range = document.createRange()
    range.setStart(wrap, offset)
    range.setEnd(wrap, offset)
    document.getSelection()!.addRange(range)
    expect(getSelectionElement()).toBe(document.getElementById(id))
  })
})

describe("getFontCSS", () => {
  it("TS-09: 正常系: 要素の計算済みスタイルを読む", () => {
    // jsdom has no canvas: the active font is not found, and the stack stays.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null)
    document.body.innerHTML =
      "<p id='p' style='font-size: 20px; color: rgb(255, 0, 0); font-weight: 700'>Hi</p>"
    const css = getFontCSS(document.getElementById("p")!)
    expect(css.fontSize).toBe("20px")
    expect(css.color).toBe("rgb(255, 0, 0)")
    expect(css.fontWeight).toBe("700")
  })
})
