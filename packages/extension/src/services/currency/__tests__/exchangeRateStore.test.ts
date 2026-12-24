import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"
import { Ipc } from "@/services/ipc"
import {
  loadExchangeRates,
  refreshExchangeRates,
  __test,
} from "../exchangeRateStore"
import { EXCHANGE_RATES_FRESH_MS, EXCHANGE_RATES_STALE_MAX_MS } from "../rates"

const NOW = 10 * EXCHANGE_RATES_STALE_MAX_MS
const table = (fetchedAt: number) => ({
  date: "2026-12-11",
  fetchedAt,
  source: "exchangeApi" as const,
  rates: { USD: 1, JPY: 160 },
})

describe("loadExchangeRates", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __test.reset()
    vi.spyOn(Date, "now").mockReturnValue(NOW)
  })
  afterEach(() => vi.restoreAllMocks())

  const store = (value: unknown) =>
    vi
      .spyOn(Storage, "get")
      .mockImplementation((async (key: unknown) =>
        key === LOCAL_STORAGE_KEY.EXCHANGE_RATES ? value : null) as never)

  it("CU-ST-01: 正常系: 新しい表は service worker に頼まない", async () => {
    store(table(NOW - 1000))
    const send = vi.spyOn(Ipc, "send")
    expect(await loadExchangeRates()).toEqual(table(NOW - 1000))
    expect(send).not.toHaveBeenCalled()
  })

  it("CU-ST-02: 正常系: 古い表は service worker に取り直させる", async () => {
    store(table(NOW - EXCHANGE_RATES_FRESH_MS - 1))
    const fresh = table(NOW)
    vi.spyOn(Ipc, "send").mockResolvedValue({ status: "ok", data: fresh })
    expect(await loadExchangeRates()).toEqual(fresh)
  })

  it("CU-ST-03: 正常系: 取得に失敗したら7日以内の表を使う", async () => {
    const old = table(NOW - EXCHANGE_RATES_STALE_MAX_MS + 1000)
    store(old)
    vi.spyOn(Ipc, "send").mockResolvedValue({ status: "error", message: "x" })
    expect(await loadExchangeRates()).toEqual(old)
  })

  it("CU-ST-04: 異常系: 使える表がなければ例外", async () => {
    store(table(NOW - EXCHANGE_RATES_STALE_MAX_MS - 1))
    vi.spyOn(Ipc, "send").mockRejectedValue(new Error("offline"))
    await expect(loadExchangeRates()).rejects.toThrow("offline")
  })

  it("CU-ST-05: 正常系: 読み込んだ表は次の選択で storage を読まずに使う", async () => {
    const get = store(table(NOW - 1000))
    await loadExchangeRates()
    await loadExchangeRates()
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("loadExchangeRates with a wrong clock or a slow network", () => {
  beforeEach(() => {
    __test.reset()
    vi.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("CU-ST-07: 異常系: 未来の日時で保存された表は取り直す", async () => {
    vi.spyOn(Storage, "get").mockResolvedValue(table(NOW + 1000))
    vi.spyOn(Ipc, "send").mockResolvedValue({ status: "ok", data: table(NOW) })
    expect(await loadExchangeRates()).toEqual(table(NOW))
  })

  it("CU-ST-08: 異常系: 取得が止まっていたら、待たずに古い表を使う", async () => {
    const old = table(NOW - EXCHANGE_RATES_FRESH_MS - 1)
    vi.spyOn(Storage, "get").mockResolvedValue(old)
    vi.spyOn(Ipc, "send").mockReturnValue(new Promise(() => {}))
    const loading = loadExchangeRates()
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await loading).toEqual(old)
  })
})

describe("refreshExchangeRates", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __test.reset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("CU-ST-06: 異常系: 取得に失敗した直後は取得し直さない", async () => {
    const stored = new Map<unknown, unknown>()
    vi.spyOn(Storage, "get").mockImplementation(
      (async (key: unknown) => stored.get(key) ?? null) as never,
    )
    vi.spyOn(Storage, "set").mockImplementation((async (
      key: unknown,
      value: unknown,
    ) => stored.set(key, value)) as never)
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("offline"))
    vi.stubGlobal("fetch", fetchMock)
    expect((await refreshExchangeRates()).status).toBe("error")
    const calls = fetchMock.mock.calls.length
    // Also after the service worker was stopped and started again.
    __test.reset()
    expect((await refreshExchangeRates()).status).toBe("error")
    expect(fetchMock.mock.calls.length).toBe(calls)
  })

  it("CU-ST-09: 異常系: 保存できなくても取得した表を返す", async () => {
    vi.spyOn(Storage, "get").mockResolvedValue(null)
    vi.spyOn(Storage, "set").mockRejectedValue(new Error("QUOTA_BYTES"))
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { date: "2026-12-11", base: "USD", quote: "JPY", rate: 160 },
        ],
      }),
    )
    expect(await refreshExchangeRates()).toMatchObject({
      status: "ok",
      data: { rates: { JPY: 160 } },
    })
  })
})
