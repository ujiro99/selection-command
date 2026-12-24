import { describe, it, expect } from "vitest"
import { formatMoney, formatPlainAmount } from "../format"

describe("formatPlainAmount", () => {
  it("CU-FM-01: 正常系: 記号と桁区切りを除き、通貨の桁数に丸める", () => {
    expect(formatPlainAmount(8712.4, "JPY", "ja")).toBe("8712")
    expect(formatPlainAmount(1234.567, "USD", "en")).toBe("1234.57")
  })

  it("CU-FM-02: 正常系: 小数点は表示と同じくロケールに従う", () => {
    expect(formatPlainAmount(1234.5, "EUR", "de")).toBe("1234,50")
  })

  it("CU-FM-03: 正常系: 負の符号を残す", () => {
    expect(formatPlainAmount(-1234.5, "USD", "en")).toBe("-1234.50")
  })

  it("CU-FM-04: 異常系: 不正な通貨コードでも数値を返す", () => {
    expect(formatPlainAmount(12.5, "??", "en")).toBe("12.5")
  })

  it("CU-FM-05: 境界値: 1未満の金額を0と表示しない", () => {
    expect(formatMoney(0.002, "USD", "en")).toBe("$0.002")
    expect(formatMoney(0.32, "JPY", "en")).toBe("¥0.32")
    expect(formatPlainAmount(0.32, "JPY", "en")).toBe("0.32")
    expect(formatMoney(0.5, "USD", "en")).toBe("$0.50")
    expect(formatMoney(0, "USD", "en")).toBe("$0.00")
  })
})
