import { describe, it, expect } from "vitest"
import { STYLE_VARIABLE } from "@/const"
import {
  usesIconColor,
  usesBackdropBlur,
  getDefaultValue,
  toCssVariables,
} from "../userStyles"

describe("usesIconColor", () => {
  const iconColor = { name: STYLE_VARIABLE.ICON_COLOR, value: "#123456" }
  const bgColor = { name: STYLE_VARIABLE.BACKGROUND_COLOR, value: "#123456" }

  it("US-04: 正常系: ダークテーマで色の設定がなければ true を返す", () => {
    expect(usesIconColor(undefined, true)).toBe(true)
    expect(usesIconColor([], true)).toBe(true)
  })

  it("US-05: 正常系: ダークテーマではアイコン色以外の色が設定されていても true を返す", () => {
    expect(usesIconColor([bgColor], true)).toBe(true)
  })

  it("US-06: 正常系: アイコン色が設定されていればテーマに関係なく true を返す", () => {
    expect(usesIconColor([iconColor], false)).toBe(true)
    expect(usesIconColor([iconColor, bgColor], true)).toBe(true)
  })

  it("US-07: 正常系: ライトテーマでアイコン色の設定がなければ false を返す", () => {
    expect(usesIconColor(undefined, false)).toBe(false)
    expect(usesIconColor([bgColor], false)).toBe(false)
  })
})

describe("getDefaultValue", () => {
  it("US-08: 正常系: ライトテーマでは通常の初期値を返す", () => {
    expect(getDefaultValue(STYLE_VARIABLE.BACKGROUND_COLOR, false)).toBe(
      "#FFFFFF",
    )
    expect(getDefaultValue(STYLE_VARIABLE.FONT_COLOR, false)).toBe("#0F172A")
  })

  it("US-09: 正常系: ダークテーマではダーク用の初期値を返す", () => {
    expect(getDefaultValue(STYLE_VARIABLE.BACKGROUND_COLOR, true)).toBe(
      "#23272F",
    )
    expect(getDefaultValue(STYLE_VARIABLE.BORDER_COLOR, true)).toBe("#3C4049")
    expect(getDefaultValue(STYLE_VARIABLE.FONT_COLOR, true)).toBe("#E2E8F0")
  })

  it("US-10: 正常系: ダーク用の初期値がない変数はテーマに関係なく同じ値を返す", () => {
    expect(getDefaultValue(STYLE_VARIABLE.FONT_SCALE, true)).toBe(1)
    expect(getDefaultValue(STYLE_VARIABLE.POPUP_DELAY, true)).toBe(250)
  })

  it("US-10-a: 正常系: 透過・ぼかし・角の丸みの初期値は現行の見た目と同じ", () => {
    expect(getDefaultValue(STYLE_VARIABLE.BACKGROUND_OPACITY, false)).toBe(1)
    expect(getDefaultValue(STYLE_VARIABLE.BACKGROUND_BLUR, true)).toBe(0)
    expect(getDefaultValue(STYLE_VARIABLE.BORDER_RADIUS, false)).toBe(6)
  })
})

describe("toCssVariables", () => {
  it("US-32: 正常系: 文字色は HSL の成分にも分けて出力する", () => {
    expect(
      toCssVariables([{ name: STYLE_VARIABLE.FONT_COLOR, value: "#ff0000" }]),
    ).toEqual({
      "--sc-font-color": "#ff0000",
      "--sc-font-color-h": "0deg",
      "--sc-font-color-s": "100%",
      "--sc-font-color-l": "50%",
    })
  })
})

describe("toCssVariables (number values)", () => {
  it("US-39: 正常系: 数値型の変数は数値ならそのまま出力する", () => {
    expect(
      toCssVariables([
        { name: STYLE_VARIABLE.BACKGROUND_OPACITY, value: "0.8" },
        { name: STYLE_VARIABLE.BORDER_RADIUS, value: "12" },
      ]),
    ).toEqual({
      "--sc-background-opacity": "0.8",
      "--sc-border-radius": "12",
    })
  })

  it("US-40: 異常系: 数値型の変数で空や数値でない値は出力しない（CSS の既定値に戻す）", () => {
    expect(
      toCssVariables([
        { name: STYLE_VARIABLE.BACKGROUND_OPACITY, value: "abc" },
        { name: STYLE_VARIABLE.BORDER_RADIUS, value: "12px" },
        { name: STYLE_VARIABLE.FONT_SCALE, value: "" },
      ]),
    ).toEqual({})
  })
})

describe("usesBackdropBlur", () => {
  const blur = (value: string) => ({
    name: STYLE_VARIABLE.BACKGROUND_BLUR,
    value,
  })
  const opacity = (value: string) => ({
    name: STYLE_VARIABLE.BACKGROUND_OPACITY,
    value,
  })

  it("US-34: 正常系: ぼかしが設定され背景が半透明なら true を返す", () => {
    expect(usesBackdropBlur([blur("12"), opacity("0.8")])).toBe(true)
  })

  it("US-35: 正常系: 設定がなければ false を返す（既定の見た目を変えない）", () => {
    expect(usesBackdropBlur(undefined)).toBe(false)
    expect(usesBackdropBlur([])).toBe(false)
  })

  it("US-36: 正常系: 背景が不透明ならぼかしが設定されていても false を返す", () => {
    expect(usesBackdropBlur([blur("12")])).toBe(false)
    expect(usesBackdropBlur([blur("12"), opacity("1")])).toBe(false)
  })

  it("US-37: 境界値: ぼかしが 0 なら背景が半透明でも false を返す", () => {
    expect(usesBackdropBlur([blur("0"), opacity("0.8")])).toBe(false)
    expect(usesBackdropBlur([opacity("0.8")])).toBe(false)
  })

  it("US-38: 異常系: 空や数値でない値は既定値として扱う", () => {
    expect(usesBackdropBlur([blur(""), opacity("0.8")])).toBe(false)
    expect(usesBackdropBlur([blur("12"), opacity("")])).toBe(false)
    expect(usesBackdropBlur([blur("abc"), opacity("0.8")])).toBe(false)
  })
})
