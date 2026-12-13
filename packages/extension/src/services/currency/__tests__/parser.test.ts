import { describe, it, expect } from "vitest"
import { parseMoney, parseNumber, MONEY_TEXT_MAX_LENGTH } from "../parser"

describe("parseNumber", () => {
  it.each([
    ["44.99", 44.99],
    ["44,99", 44.99],
    ["1,234", 1234],
    ["1.234", 1234],
    ["1,234.56", 1234.56],
    ["1.234,56", 1234.56],
    ["1 234,56", 1234.56],
    ["1'234.50", 1234.5],
    ["1,234,567", 1234567],
    ["12,34,567.00", 1234567],
    ["0.125", 0.125],
    ["1.2345", 1.2345],
    ["1000", 1000],
  ])("CU-PN-01-%#: 正常系: %s を %d と読む", (written, expected) => {
    expect(parseNumber(written)).toBeCloseTo(expected)
  })

  it("CU-PN-02: 異常系: 小数点が2つある数は読まない", () => {
    expect(parseNumber("1,234.5.6")).toBeNull()
  })
})

describe("parseMoney", () => {
  it.each([
    ["£44.99", 44.99, "GBP", "£"],
    ["44,99 €", 44.99, "EUR", "€"],
    ["€1.234,50", 1234.5, "EUR", "€"],
    ["USD 10", 10, "USD", "USD"],
    ["44.99 usd", 44.99, "USD", "usd"],
    ["1,000円", 1000, "JPY", "円"],
    ["1.2万円", 12000, "JPY", "円"],
    ["5千円", 5000, "JPY", "円"],
    ["US$ 1,234.56", 1234.56, "USD", "US$"],
    ["C$20", 20, "CAD", "C$"],
    ["R$ 99,90", 99.9, "BRL", "R$"],
    ["$5M", 5_000_000, "USD", "$"],
    ["₹1,00,000", 100000, "INR", "₹"],
    ["100 kr", 100, "SEK", "kr"],
    ["1 234,56 zł", 1234.56, "PLN", "zł"],
    ["Price: £44.99 (incl. VAT)", 44.99, "GBP", "£"],
  ])(
    "CU-PM-01-%#: 正常系: %s の金額と通貨を読む",
    (text, amount, currency, symbol) => {
      const money = parseMoney(text)
      expect(money).not.toBeNull()
      expect(money?.amount).toBeCloseTo(amount)
      expect(money?.currency).toBe(currency)
      expect(money?.symbol).toBe(symbol)
    },
  )

  it("CU-PM-02: 正常系: 全角の数字と記号を読む", () => {
    expect(parseMoney("１，０００円")).toMatchObject({
      amount: 1000,
      currency: "JPY",
    })
    expect(parseMoney("￥500")).toMatchObject({ amount: 500, currency: "JPY" })
  })

  it("CU-PM-03: 正常系: 曖昧な記号の通貨をページの言語から選ぶ", () => {
    expect(parseMoney("$10")).toMatchObject({
      currency: "USD",
      ambiguous: true,
    })
    expect(parseMoney("$10", "en-CA")?.currency).toBe("CAD")
    expect(parseMoney("$10", "en-AU")?.currency).toBe("AUD")
    expect(parseMoney("¥100", "zh-CN")?.currency).toBe("CNY")
    expect(parseMoney("¥100", "zh")?.currency).toBe("CNY")
    expect(parseMoney("¥100", "ja")?.currency).toBe("JPY")
    expect(parseMoney("100 kr", "nb")?.currency).toBe("NOK")
    expect(parseMoney("100 kr", "da-DK")?.currency).toBe("DKK")
  })

  it("CU-PM-04: 正常系: 一意な記号は曖昧としない", () => {
    expect(parseMoney("£1")?.ambiguous).toBe(false)
    expect(parseMoney("US$1")?.ambiguous).toBe(false)
  })

  it("CU-PM-05: 正常系: 隣の通貨コードで曖昧な記号を決める", () => {
    expect(parseMoney("$10 CAD")).toMatchObject({
      amount: 10,
      currency: "CAD",
      ambiguous: false,
    })
  })

  it.each([
    [""],
    ["44.99"],
    ["2026-12-13"],
    ["Version 1.5.0"],
    ["Call 03-1234-5678"],
    ["$10 – $20"],
    ["£5 and €6"],
    ["€10 USD"],
    ["$0"],
    ["for 10"],
    ["Fruit 10"],
  ])("CU-PM-06-%#: 異常系: %j には金額が1つだけ含まれないので null", (text) => {
    expect(parseMoney(text)).toBeNull()
  })

  it("CU-PM-07: 境界値: 長いテキストは解析しない", () => {
    const text = `£44.99 ${"x".repeat(MONEY_TEXT_MAX_LENGTH)}`
    expect(parseMoney(text)).toBeNull()
  })

  it("CU-PM-08: 異常系: 文字の通貨記号は単語の一部なら通貨としない", () => {
    // "Rs" in "Hours", "kr" in "Ukraine".
    expect(parseMoney("Hours 10")).toBeNull()
    expect(parseMoney("10 krone")).toBeNull()
  })
})
