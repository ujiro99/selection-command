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

  it("CU-PM-09: 異常系: 数の前の小文字の単語は通貨コードとしない", () => {
    expect(parseMoney("try 3")).toBeNull()
    expect(parseMoney("cop 5")).toBeNull()
  })

  it("CU-PM-10: 正常系: 漢数字の単位を重ねた金額を読む", () => {
    expect(parseMoney("1万2000円")?.amount).toBe(12000)
    expect(parseMoney("1億2000万円")?.amount).toBe(120_000_000)
  })

  it.each([
    ["1,200万5000円", 12_005_000],
    ["1万2,000円", 12_000],
    ["1億2,000万円", 120_000_000],
    ["1億2,345万6,789円", 123_456_789],
    ["1.5億2,000万円", 170_000_000],
    ["1,200万円", 12_000_000],
    ["1.2万円", 12_000],
  ])(
    "CU-PM-18-%#: 正常系: 漢数字の単位と桁区切りが混ざった %s を読む",
    (text, amount) => {
      expect(parseMoney(text)?.amount).toBe(amount)
    },
  )

  it("CU-PM-11: 正常系: 文末のピリオドが付いた kr をページの言語で選ぶ", () => {
    expect(parseMoney("100 kr.", "sv-SE")?.currency).toBe("SEK")
    expect(parseMoney("100 kr.", "nb")?.currency).toBe("NOK")
    expect(parseMoney("100 kr.")?.currency).toBe("DKK")
  })

  it("CU-PM-12: 正常系: $ のペソをページの地域から選ぶ", () => {
    expect(parseMoney("$10", "es-AR")?.currency).toBe("ARS")
    expect(parseMoney("$10", "es-CL")?.currency).toBe("CLP")
    expect(parseMoney("$10", "es-CO")?.currency).toBe("COP")
  })

  it.each([["TOP 10"], ["ALL 3"], ["AMD 7"], ["CVE 2024"], ["SOS 5"]])(
    "CU-PM-13-%#: 異常系: 単語やラベルと紛らわしいコード %j は通貨としない",
    (text) => {
      expect(parseMoney(text)).toBeNull()
    },
  )

  it("CU-PM-14: 正常系: 実際に使われる通貨のコードは大文字なら通貨とする", () => {
    expect(parseMoney("PHP 8.3")?.currency).toBe("PHP")
    expect(parseMoney("TRY 3")?.currency).toBe("TRY")
  })

  it("CU-PM-15: 正常系: 円・元・원 の直後に文字が続いても金額を読む", () => {
    expect(parseMoney("価格は1,000円です")).toMatchObject({
      amount: 1000,
      currency: "JPY",
    })
    expect(parseMoney("100元人民币")?.currency).toBe("CNY")
    expect(parseMoney("1000원입니다")?.currency).toBe("KRW")
    // Before the number, a word ending in "元" is not the currency.
    expect(parseMoney("第一单元 10")).toBeNull()
  })

  it("CU-PM-16: 異常系: 数の後の英単語と同じ小文字のコードは通貨としない", () => {
    expect(parseMoney("Buy 1 pen")).toBeNull()
    expect(parseMoney("2 cop cars")).toBeNull()
    expect(parseMoney("10 PEN")?.currency).toBe("PEN")
  })

  it("CU-PM-17: 正常系: 小数のあとの数をスペース区切りの桁としない", () => {
    expect(parseMoney("£1.25 500g")?.amount).toBe(1.25)
    expect(parseMoney("€1 234 567,89")?.amount).toBe(1234567.89)
  })
})
