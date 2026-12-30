import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  recordSelectionActivity,
  readSelectionActivity,
  __test,
} from "../selectionActivity"

const store = new Map<string, unknown>()

vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    update: vi.fn(async (key: string, updater: (v: unknown) => unknown) => {
      store.set(key, updater(store.get(key) ?? null))
      return true
    }),
  },
  SESSION_STORAGE_KEY: { SELECTION_ACTIVITY: "selectionActivity" },
}))

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("selectionActivity", () => {
  beforeEach(() => {
    store.clear()
    __test.reset()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-30T00:00:00Z"))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("SA-01: 文字を選んだ時刻とメニューを出した時刻を別々に記録する", async () => {
    recordSelectionActivity("selectedAt")
    await flush()
    vi.setSystemTime(new Date("2026-12-30T00:00:05Z"))
    recordSelectionActivity("menuShownAt")
    await flush()

    expect(await readSelectionActivity()).toEqual({
      selectedAt: new Date("2026-12-30T00:00:00Z").getTime(),
      menuShownAt: new Date("2026-12-30T00:00:05Z").getTime(),
    })
  })

  it("SA-02: 1秒以内の連続した記録は間引く", async () => {
    recordSelectionActivity("selectedAt")
    await flush()
    vi.setSystemTime(new Date("2026-12-30T00:00:00.500Z"))
    recordSelectionActivity("selectedAt")
    await flush()

    expect((await readSelectionActivity()).selectedAt).toBe(
      new Date("2026-12-30T00:00:00Z").getTime(),
    )
  })

  it("SA-03: 何も記録されていなければ空のオブジェクトを返す", async () => {
    expect(await readSelectionActivity()).toEqual({})
  })
})
