import { describe, it, expect } from "vitest"
import {
  isLinkHoldDurationSavable,
  LINK_HOLD_DURATION_MIN,
} from "../holdDuration"

describe("isLinkHoldDurationSavable", () => {
  it("HD-01: 正常系: 最小値以上に変更した値は保存できる", () => {
    expect(isLinkHoldDurationSavable(LINK_HOLD_DURATION_MIN, 300)).toBe(true)
    expect(isLinkHoldDurationSavable(250, 300)).toBe(true)
  })

  it("HD-02: 異常系: 最小値未満に変更した値は保存できない", () => {
    expect(isLinkHoldDurationSavable(90, 300)).toBe(false)
    expect(isLinkHoldDurationSavable(50, 80)).toBe(false)
  })

  it("HD-03: 正常系: 変更していない既存の最小値未満の値はそのまま保存できる", () => {
    expect(isLinkHoldDurationSavable(50, 50)).toBe(true)
  })

  it("HD-04: 正常系: 未入力の値は保存を妨げない", () => {
    expect(isLinkHoldDurationSavable(undefined, 300)).toBe(true)
    expect(isLinkHoldDurationSavable(NaN, 300)).toBe(true)
  })
})
