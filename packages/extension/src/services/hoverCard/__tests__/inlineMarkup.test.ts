import { describe, it, expect } from "vitest"
import {
  ANY_MARK,
  __test,
  fromMarkup,
  toMarkup,
  uniformStyle,
} from "../inlineMarkup"
import type { TextSpan } from "../textBlocks"

const bold = (text: string): TextSpan => ({ text, bold: true })

describe("toMarkup", () => {
  it("IM-01: 正常系: スタイルを記号に、コードを番号つきの目印にする", () => {
    expect(
      toMarkup(
        [
          bold("a"),
          { text: " b " },
          { text: "c", italic: true },
          { text: " " },
          { text: "d", strike: true },
          { text: " " },
          { text: "x*y", code: true },
        ],
        "markdown",
      ),
    ).toEqual({
      text: "**a** b *c* ~~d~~ {{1}}",
      codes: ["x*y"],
      notation: "markdown",
      hasLinks: false,
    })
  })

  it("IM-02: 境界値: 端の空白は記号の外に出す", () => {
    expect(
      toMarkup([{ text: "a" }, bold(" b "), { text: "c" }], "markdown")?.text,
    ).toBe("a **b** c")
  })

  it("IM-03: 正常系: 太字の中のコードと斜体は、太字を閉じずに続ける", () => {
    expect(
      toMarkup(
        [
          bold("Run "),
          { text: "npm i", bold: true, code: true },
          bold(" "),
          { text: "now", bold: true, italic: true },
        ],
        "markdown",
      )?.text,
    ).toBe("**Run {{1}} *now***")
  })

  it.each(["5 * 3", "~~", "{{1}}"])(
    "IM-04: 異常系: 原文が記号と紛らわしい文字を含むなら null: %s",
    (text) => {
      expect(toMarkup([bold("a"), { text }], "markdown")).toBeNull()
    },
  )
})

describe("fromMarkup", () => {
  const spans: TextSpan[] = [
    bold("a"),
    { text: " b " },
    { text: "code", code: true },
  ]
  const markup = toMarkup(spans, "markdown")!

  it("IM-05: 正常系: 語順が変わっても、スタイルとコードを戻す", () => {
    expect(fromMarkup("{{ 1 }} を**あ**", markup)).toEqual([
      { text: "code", code: true },
      { text: " を" },
      bold("あ"),
    ])
  })

  it.each(["markdown", "tags"] as const)(
    "IM-06: 正常系: 隣り合う・重なるスタイルを往復できる: %s",
    (notation) => {
      const nested: TextSpan[] = [
        { text: "a", italic: true },
        { text: "b", italic: true, bold: true },
        { text: "c", bold: true },
        { text: "d", strike: true },
      ]
      const m = toMarkup(nested, notation)!
      expect(fromMarkup(m.text, m)).toEqual(nested)
    },
  )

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

describe("tags", () => {
  const spans: TextSpan[] = [
    { text: "a", italic: true },
    { text: "b", italic: true, bold: true },
    { text: "c 5 * 3", bold: true },
  ]
  const markup = toMarkup(spans, "tags")!

  it("IM-09: 正常系: タグは入れ子が崩れないように閉じて開き直す", () => {
    expect(markup.text).toBe("<i>a<b>b</b></i><b>c 5 * 3</b>")
  })

  it("IM-10: 異常系: 原文がタグを含むなら null", () => {
    expect(toMarkup([bold("a"), { text: "<b>" }], "tags")).toBeNull()
  })

  it.each([
    ["閉じるタグだけ", "あ</b>"],
    ["順序が逆", "</b>あ<b>"],
    ["壊れたタグ", "<b>あ</b> <b"],
  ])("IM-11: 異常系: 崩れた訳文は null: %s", (_, text) => {
    const m = toMarkup([bold("a"), { text: " b" }], "tags")!
    expect(fromMarkup(text, m)).toBeNull()
  })
})

describe("links", () => {
  const link = (text: string): TextSpan => ({ text, link: true })

  it.each([
    ["markdown", "**[a]** [b] [c]"],
    ["tags", "<b><a>a</a></b> <a>b</a> <a>c</a>"],
  ] as const)(
    "IM-12: 正常系: リンクを記号にして往復でき、並んだリンクはつなげない: %s",
    (notation, text) => {
      const spans: TextSpan[] = [
        { text: "a", bold: true, link: true },
        { text: " " },
        link("b"),
        { text: " " },
        link("c"),
      ]
      const m = toMarkup(spans, notation)!
      expect(m.text).toBe(text)
      expect(fromMarkup(m.text, m)).toEqual(spans)
    },
  )

  it("IM-13: 正常系: 大文字で返ったタグも読み取る", () => {
    const m = toMarkup([link("文書"), { text: "を見る" }], "tags")!
    expect(fromMarkup("See <A>Documents</A>", m)).toEqual([
      { text: "See " },
      link("Documents"),
    ])
  })

  it("IM-14: 境界値: 角括弧は、リンクがあるときだけ記号として扱う", () => {
    expect(toMarkup([link("a"), { text: "[1]" }], "markdown")).toBeNull()
    const m = toMarkup([bold("Save"), { text: " it" }], "markdown")!
    expect(fromMarkup("[**保存**] する", m)).toEqual([
      { text: "[" },
      bold("保存"),
      { text: "] する" },
    ])
  })
})

describe("uniformStyle", () => {
  it("IM-08: 境界値: 空白を除いて1つのスタイルならそれを、混在なら null を返す", () => {
    expect(uniformStyle([bold("a")])).toEqual({ bold: true })
    expect(uniformStyle([bold("a"), { text: "b" }])).toBeNull()
  })
})

describe("escapeRegExp", () => {
  const { escapeRegExp } = __test

  it.each([
    ["バックスラッシュ", "a\\b"],
    ["末尾のバックスラッシュ", "**\\"],
    ["記号すべて", ".*+?^${}()|[]\\/"],
  ])("IM-15: 正常系: 記号をそのままの文字として扱う: %s", (_, text) => {
    const pattern = new RegExp(`^${escapeRegExp(text)}$`)
    expect(pattern.test(text)).toBe(true)
  })

  it("IM-16: 異常系: バックスラッシュのあとの記号も文字のまま一致する", () => {
    // Escaping only "*" would give a pattern for "any number of backslashes",
    // which matches the empty string.
    const pattern = new RegExp(`^${escapeRegExp("\\*")}$`)
    expect(pattern.test("\\*")).toBe(true)
    expect(pattern.test("")).toBe(false)
    expect(pattern.test("\\\\")).toBe(false)
  })

  it.each(["**", "~~", "*", "[", "]", "<b>", "</b>", "<a>", "</a>"])(
    "IM-17: 正常系: ANY_MARK は記号 %s だけに一致する",
    (mark) => {
      const pattern = new RegExp(`^(?:${ANY_MARK})$`)
      expect(pattern.test(mark)).toBe(true)
      expect(pattern.test(`\\${mark}`)).toBe(false)
    },
  )
})
