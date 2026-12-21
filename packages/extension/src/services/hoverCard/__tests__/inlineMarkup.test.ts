import { describe, it, expect } from "vitest"
import { fromMarkup, toMarkup, uniformStyle } from "../inlineMarkup"
import type { TextSpan } from "../textBlocks"

const bold = (text: string): TextSpan => ({ text, bold: true })

describe("toMarkup", () => {
  it("IM-01: 正常系: スタイルを記号に、コードを番号つきの目印にする", () => {
    expect(
      toMarkup([
        bold("a"),
        { text: " b " },
        { text: "c", italic: true },
        { text: " " },
        { text: "d", strike: true },
        { text: " " },
        { text: "x*y", code: true },
      ]),
    ).toEqual({ text: "**a** b *c* ~~d~~ {{1}}", codes: ["x*y"] })
  })

  it("IM-02: 境界値: 端の空白は記号の外に出す", () => {
    expect(toMarkup([{ text: "a" }, bold(" b "), { text: "c" }])?.text).toBe(
      "a **b** c",
    )
  })

  it("IM-03: 正常系: 太字の中のコードと斜体は、太字を閉じずに続ける", () => {
    expect(
      toMarkup([
        bold("Run "),
        { text: "npm i", bold: true, code: true },
        bold(" "),
        { text: "now", bold: true, italic: true },
      ])?.text,
    ).toBe("**Run {{1}} *now***")
  })

  it.each(["5 * 3", "~~", "{{1}}"])(
    "IM-04: 異常系: 原文が記号と紛らわしい文字を含むなら null: %s",
    (text) => {
      expect(toMarkup([bold("a"), { text }])).toBeNull()
    },
  )
})

describe("fromMarkup", () => {
  const spans: TextSpan[] = [
    bold("a"),
    { text: " b " },
    { text: "code", code: true },
  ]
  const markup = toMarkup(spans)!

  it("IM-05: 正常系: 語順が変わっても、スタイルとコードを戻す", () => {
    expect(fromMarkup("{{ 1 }} を**あ**", markup)).toEqual([
      { text: "code", code: true },
      { text: " を" },
      bold("あ"),
    ])
  })

  it("IM-06: 正常系: 隣り合う・重なるスタイルを往復できる", () => {
    const nested: TextSpan[] = [
      { text: "a", italic: true },
      { text: "b", italic: true, bold: true },
      { text: "c", bold: true },
      { text: "d", strike: true },
    ]
    const m = toMarkup(nested)!
    expect(fromMarkup(m.text, m)).toEqual(nested)
  })

  it.each([
    ["記号が片方だけ", "あ** {{1}}"],
    ["記号がない", "あ {{1}}"],
    ["中身が空", "**** あ {{1}}"],
    ["目印がない", "**あ**"],
    ["目印が重複", "**あ** {{1}} {{1}}"],
    ["別の番号", "**あ** {{2}}"],
    ["目印が壊れた", "**あ** {{1}} }}"],
  ])("IM-07: 異常系: 崩れた訳文は null: %s", (_, text) => {
    expect(fromMarkup(text, markup)).toBeNull()
  })
})

describe("uniformStyle", () => {
  it("IM-08: 境界値: 空白を除いて1つのスタイルならそれを、混在なら null を返す", () => {
    expect(uniformStyle([bold("a")])).toEqual({ bold: true })
    expect(uniformStyle([bold("a"), { text: "b" }])).toBeNull()
  })
})
