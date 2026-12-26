import { describe, it, expect, vi, afterEach } from "vitest"
import { rateBetween, fetchExchangeRates, isExchangeRates } from "../rates"
import { convertMoney } from "../conversion"

const json = (body: unknown, status = 200) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
})

describe("fetchExchangeRates", () => {
  const fetchMock = vi.fn()
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    fetchMock.mockReset()
  })
  const run = () => {
    vi.stubGlobal("fetch", fetchMock)
    vi.spyOn(Date, "now").mockReturnValue(1000)
    return fetchExchangeRates()
  }

  const row = (quote: string, rate: unknown, date = "2026-12-12") => ({
    date,
    base: "USD",
    quote,
    rate,
  })

  it("CU-RT-01: 正常系: Frankfurter の行の一覧を、通貨ごとの日付つきの表にする", async () => {
    fetchMock.mockResolvedValueOnce(
      json([
        row("JPY", 160),
        row("AMD", 357.7, "2026-12-11"),
        row("AAVE", 0.01),
        row("EUR", null),
        row("USD", 1),
      ]),
    )
    const result = await run()
    expect(result).toMatchObject({
      status: "ok",
      data: {
        date: "2026-12-12",
        dates: { JPY: "2026-12-12", AMD: "2026-12-11" },
        fetchedAt: 1000,
        source: "frankfurter",
      },
    })
    expect(result.status === "ok" && result.data.rates).toEqual({
      JPY: 160,
      AMD: 357.7,
      USD: 1,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // Only the rate table is requested: no selection in the URL. The HTTP
    // cache, which may hold an old table, is revalidated.
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.frankfurter.dev/v2/rates?base=USD",
      expect.objectContaining({ cache: "no-cache" }),
    )
  })

  it("CU-RT-02: 正常系: 失敗したら exchange-api、次にそのミラーを使う", async () => {
    fetchMock
      .mockResolvedValueOnce(json(null, 503))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        json({ date: "2026-12-11", usd: { jpy: 160, eur: 0.9, "1inch": 20 } }),
      )
    const result = await run()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result).toEqual({
      status: "ok",
      data: {
        date: "2026-12-11",
        fetchedAt: 1000,
        source: "exchangeApi",
        rates: { JPY: 160, EUR: 0.9, USD: 1 },
      },
    })
  })

  it("CU-RT-04: 異常系: Frankfurter の一覧が空なら次の取得元を使う", async () => {
    fetchMock
      .mockResolvedValueOnce(json([]))
      .mockResolvedValueOnce(json({ date: "2026-12-11", usd: { jpy: 160 } }))
    expect(await run()).toMatchObject({
      status: "ok",
      data: { source: "exchangeApi" },
    })
  })

  it("CU-RT-05: 異常系: 使えるレートが1つもない表は次の取得元を使う", async () => {
    fetchMock
      .mockResolvedValueOnce(json([row("JPY", null)]))
      .mockResolvedValueOnce(json({ date: "2026-12-11", usd: { jpy: 160 } }))
    expect(await run()).toMatchObject({
      status: "ok",
      data: { source: "exchangeApi" },
    })
  })

  it("CU-RT-03: 異常系: すべて失敗したら error を返す", async () => {
    fetchMock.mockResolvedValue(json({ unexpected: true }))
    const result = await run()
    expect(result.status).toBe("error")
  })
})

describe("convert", () => {
  const rates = {
    date: "2026-12-11",
    fetchedAt: 0,
    source: "exchangeApi" as const,
    rates: { USD: 1, JPY: 160, GBP: 0.8 },
  }

  it("CU-CV-01: 正常系: USD 基準の表から2通貨間のレートを求める", () => {
    expect(rateBetween(rates, "GBP", "JPY")).toBeCloseTo(200)
  })

  it("CU-CV-02: 異常系: 表にない通貨は null", () => {
    expect(rateBetween(rates, "XXX", "JPY")).toBeNull()
  })

  it("CU-CV-03: 正常系: 換算結果にレートと日付を含める", () => {
    const money = {
      amount: 44.99,
      currency: "GBP",
      symbol: "£",
      ambiguous: false,
    }
    expect(convertMoney(money, "JPY", rates)).toMatchObject({
      to: "JPY",
      rate: 200,
      date: "2026-12-11",
    })
  })

  it("CU-CV-06: 正常系: 通貨ごとの日付があれば、2通貨の古いほうを使う", () => {
    const dated = {
      ...rates,
      date: "2026-12-12",
      dates: { JPY: "2026-12-12", GBP: "2026-12-10" },
    }
    const money = { amount: 1, currency: "GBP", symbol: "£", ambiguous: false }
    expect(convertMoney(money, "JPY", dated)).toMatchObject({
      date: "2026-12-10",
    })
    // USD, the base, has no date of its own.
    expect(
      convertMoney({ ...money, currency: "USD" }, "JPY", dated),
    ).toMatchObject({ date: "2026-12-12" })
  })

  it("CU-CV-04: 異常系: 同じ通貨と表にない通貨は理由を返す", () => {
    const money = { amount: 1, currency: "JPY", symbol: "円", ambiguous: false }
    expect(convertMoney(money, "JPY", rates)).toBe("sameCurrency")
    expect(convertMoney(money, "EUR", rates)).toBe("unsupported")
  })

  it("CU-CV-05: 異常系: 形の違う保存値は表とみなさない", () => {
    expect(isExchangeRates(rates)).toBe(true)
    expect(isExchangeRates({ date: "x" })).toBe(false)
    expect(isExchangeRates(null)).toBe(false)
  })
})
