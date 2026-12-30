import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  OPTION_OPEN_SOURCE,
  recordOptionOpenSource,
  consumeOptionOpenSource,
} from "../optionOpenSource"

const store = new Map<string, unknown>()

vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value)
      return true
    }),
    remove: vi.fn(async (key: string) => {
      store.delete(key)
      return true
    }),
  },
  SESSION_STORAGE_KEY: { OPTION_OPEN_SOURCE: "optionOpenSource" },
}))

describe("optionOpenSource", () => {
  beforeEach(() => {
    store.clear()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-30T00:00:00Z"))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("OOS-01: 記録した開き方を読み出し、読んだら消す", async () => {
    await recordOptionOpenSource(OPTION_OPEN_SOURCE.TOOLBAR_ICON)

    expect(await consumeOptionOpenSource()).toBe("toolbar_icon")
    expect(await consumeOptionOpenSource()).toBe("direct")
  })

  it("OOS-02: 何も記録されていなければ direct を返す", async () => {
    expect(await consumeOptionOpenSource()).toBe("direct")
  })

  it("OOS-03: 10秒より前の記録は direct とみなす", async () => {
    await recordOptionOpenSource(OPTION_OPEN_SOURCE.HUB)
    vi.advanceTimersByTime(10_001)

    expect(await consumeOptionOpenSource()).toBe("direct")
    expect(store.size).toBe(0)
  })

  it("OOS-04: ストレージを読めなくても direct を返す", async () => {
    const { Storage } = await import("@/services/storage")
    vi.mocked(Storage.get).mockRejectedValueOnce(new Error("denied"))
    vi.spyOn(console, "warn").mockImplementation(() => {})

    expect(await consumeOptionOpenSource()).toBe("direct")
  })
})
