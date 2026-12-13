/**
 * Checks the currency samples of the e2e test page (packages/pages, /test)
 * against the parser, so that the page does not tell the manual tester a
 * reading the extension no longer makes.
 */
import { describe, it, expect } from "vitest"
import { parseMoney } from "../parser"
import { TARGET_CURRENCIES } from "../currencies"
import {
  SUPPORTED_CURRENCY_SAMPLES,
  FORMAT_SAMPLES,
  AMBIGUOUS_SAMPLES,
  PAGE_LANGUAGES,
  UNSUPPORTED_SAMPLES,
} from "../../../../../pages/src/app/[lang]/(site)/test/currencySamples"

/**
 * Read a note such as "USD; CAD with en-CA, AUD with en-AU": the currency
 * without lang, then the currency for each lang.
 */
function readAmbiguousNote(note: string) {
  const [first, rest = ""] = note.split(";")
  const byLang = [...rest.matchAll(/([A-Z]{3}) with ([\w-]+)/g)].map(
    ([, currency, lang]) => ({ currency, lang }),
  )
  return { defaultCurrency: first.trim(), byLang }
}

describe("test page currency samples", () => {
  it("CU-SM-01: 正常系: 換算先の通貨をすべて、重複なく載せている", () => {
    const codes = SUPPORTED_CURRENCY_SAMPLES.map((s) => s.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect([...codes].sort()).toEqual([...TARGET_CURRENCIES].sort())
  })

  it.each(
    SUPPORTED_CURRENCY_SAMPLES.flatMap((s) =>
      [...s.withSymbol, s.withCode].map((text) => [text, s.code] as const),
    ),
  )("CU-SM-02-%#: 正常系: %j を %s の金額として読む", (text, code) => {
    expect(parseMoney(text)?.currency).toBe(code)
  })

  it.each(FORMAT_SAMPLES.map((s) => [s.text, s] as const))(
    "CU-SM-03-%#: 正常系: 書き方のサンプル %j を表どおりに読む",
    (text, sample) => {
      const money = parseMoney(text)
      expect(money?.currency).toBe(sample.currency)
      if (sample.amount != null)
        expect(money?.amount).toBeCloseTo(sample.amount)
    },
  )

  it.each(AMBIGUOUS_SAMPLES.map((s) => [s.text, s.note] as const))(
    "CU-SM-04-%#: 正常系: 曖昧な記号 %j の通貨を備考どおりページの言語から選ぶ",
    (text, note) => {
      const { defaultCurrency, byLang } = readAmbiguousNote(note)
      // A note in another form would check nothing.
      expect(defaultCurrency).toMatch(/^[A-Z]{3}$/)
      expect(byLang.length).toBeGreaterThan(0)

      const money = parseMoney(text)
      expect(money?.ambiguous).toBe(true)
      expect(money?.currency).toBe(defaultCurrency)
      for (const { currency, lang } of byLang) {
        // The note's languages must be ones the page's buttons offer.
        expect(PAGE_LANGUAGES).toContain(lang)
        expect(parseMoney(text, lang)?.currency, lang).toBe(currency)
      }
    },
  )

  it.each(UNSUPPORTED_SAMPLES.map((s) => [s.text, s] as const))(
    "CU-SM-05-%#: 異常系: 換算しないサンプル %j を表どおりに読む",
    (text, sample) => {
      const money = parseMoney(text)
      expect(money?.currency ?? null).toBe(sample.currency)
      if (sample.amount != null)
        expect(money?.amount).toBeCloseTo(sample.amount)
    },
  )
})
