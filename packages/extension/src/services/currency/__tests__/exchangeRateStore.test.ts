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
})
