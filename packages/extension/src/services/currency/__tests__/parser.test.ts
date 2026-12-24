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

  it.each([
    ["3千万円", 30_000_000],
    ["1億3千万円", 130_000_000],
    ["5千3百万円", 53_000_000],
    ["1兆2,000億円", 1_200_000_000_000],
    ["1兆円", 1_000_000_000_000],
  ])(
    "CU-PM-19-%#: 正常系: 千万などを重ねた単位の %s を読む",
    (text, amount) => {
      expect(parseMoney(text)?.amount).toBe(amount)
    },
  )

  it.each([
    ["$1.2 million", 1_200_000, "USD"],
    ["5 million USD", 5_000_000, "USD"],
    ["$5 Billion", 5_000_000_000, "USD"],
    ["$5m", 5_000_000, "USD"],
    ["$100 bn", 100_000_000_000, "USD"],
    ["$1.5T", 1_500_000_000_000, "USD"],
    ["5 Mio. €", 5_000_000, "EUR"],
  ])(
    "CU-PM-20-%#: 正常系: 英単語などの桁の単位が付いた %s を読む",
    (text, amount, currency) => {
      const money = parseMoney(text)
      expect(money?.amount).toBeCloseTo(amount)
      expect(money?.currency).toBe(currency)
    },
  )

  it.each([["$5 M"], ["R$ 5 mil"], ["€3 millones"], ["€2 milliards"]])(
    "CU-PM-21-%#: 異常系: 読めない桁の単位が付いた %j は金額としない",
    (text) => {
      expect(parseMoney(text)).toBeNull()
    },
  )

  it("CU-PM-22: 正常系: 元と Rs の通貨をページの地域から選ぶ", () => {
    expect(parseMoney("1,200元", "zh-TW")?.currency).toBe("TWD")
    expect(parseMoney("100元", "zh-HK")?.currency).toBe("HKD")
    expect(parseMoney("100元", "zh-CN")?.currency).toBe("CNY")
    expect(parseMoney("NT$100元")?.currency).toBe("TWD")
    expect(parseMoney("Rs. 2,999", "en-PK")?.currency).toBe("PKR")
    expect(parseMoney("Rs 2,999", "en-IN")?.currency).toBe("INR")
  })

  it.each([
    ["CAD $10", "CAD"],
    ["AUD $10", "AUD"],
    ["US $10", "USD"],
    ["AU $10", "AUD"],
    ["10 $ CAD", "CAD"],
    ["10 $ CA", "CAD"],
  ])(
    "CU-PM-23-%#: 正常系: 記号と離れたコードや地域で %s の通貨を決める",
    (text, currency) => {
      expect(parseMoney(text)).toMatchObject({
        amount: 10,
        currency,
        ambiguous: false,
      })
    },
  )

  it("CU-PM-24: 正常系: 小数が3桁の通貨のドットを小数点とする", () => {
    expect(parseMoney("KWD 3.250")?.amount).toBe(3.25)
    expect(parseMoney("1.500 OMR")?.amount).toBe(1.5)
    expect(parseMoney("KWD 1,250")?.amount).toBe(1250)
    expect(parseMoney("KWD 1,250.500")?.amount).toBe(1250.5)
  })

  it.each([
    ["$10-20"],
    ["$10–20"],
    ["10-20 USD"],
    ["1,000~2,000円"],
    ["1,000〜2,000円"],
  ])("CU-PM-25-%#: 異常系: 範囲 %j は1つの金額としない", (text) => {
    expect(parseMoney(text)).toBeNull()
  })

  it("CU-PM-26: 正常系: 範囲ではないダッシュの付いた金額を読む", () => {
    expect(parseMoney("£44.99 -20%")?.amount).toBe(44.99)
    expect(parseMoney("£44.99-20%")?.amount).toBe(44.99)
    expect(parseMoney("iPhone 15 - 999 USD")?.amount).toBe(999)
    expect(parseMoney("1,000円〜")?.amount).toBe(1000)
  })

  it("CU-PM-27: 正常系: ピリオドで終わる記号の直後の数を読む", () => {
    expect(parseMoney("Rs.500")).toMatchObject({ amount: 500, currency: "INR" })
    expect(parseMoney("kr.100", "da")?.currency).toBe("DKK")
  })

  it("CU-PM-28: 正常系: 次の数に付いた記号を前の数の通貨としない", () => {
    expect(parseMoney("iPhone 15 $999")).toMatchObject({
      amount: 999,
      currency: "USD",
    })
    expect(parseMoney("Item 3 €20")?.amount).toBe(20)
  })

  it("CU-PM-29: 正常系: 価格の後の重さや容量を桁としない", () => {
    expect(parseMoney("£2 500g")?.amount).toBe(2)
    expect(parseMoney("€3 750 ml")?.amount).toBe(3)
    expect(parseMoney("1 234kr")?.amount).toBe(1234)
  })

  it("CU-PM-30: 正常系: 前の価格に付いた記号を次の数の通貨としない", () => {
    expect(parseMoney("12,99 € 2 Stück")?.amount).toBe(12.99)
    expect(parseMoney("5€ 10 Stück")?.amount).toBe(5)
    expect(parseMoney("12.99 USD 2 left")?.amount).toBe(12.99)
    expect(parseMoney("€ 20")?.amount).toBe(20)
  })

  it("CU-PM-31: 正常系: 数の前の kr. の通貨をページの言語から選ぶ", () => {
    expect(parseMoney("kr. 299", "nb")?.currency).toBe("NOK")
    expect(parseMoney("kr. 299", "sv-SE")?.currency).toBe("SEK")
    expect(parseMoney("kr. 299")?.currency).toBe("DKK")
  })

  it("CU-PM-32: 正常系: アンダースコア区切りの言語からも地域を読む", () => {
    expect(parseMoney("$10", "en_CA")?.currency).toBe("CAD")
  })

  it("CU-PM-33: 正常系: 金額に付いた負の符号を残す", () => {
    expect(parseMoney("-$50")?.amount).toBe(-50)
    expect(parseMoney("Refund −50.00 €")?.amount).toBe(-50)
    expect(parseMoney("- $50")?.amount).toBe(50)
  })
})
