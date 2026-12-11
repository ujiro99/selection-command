import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const { mockStorage } = vi.hoisted(() => ({
  mockStorage: { get: vi.fn(), set: vi.fn() },
}))

vi.mock("@/services/storage", () => ({
  Storage: mockStorage,
  LOCAL_STORAGE_KEY: { CACHES: "caches" },
}))

import { VERSION } from "@/const"
import { getAiServices } from "../aiPrompt"
import { AI_SERVICES_FALLBACK } from "../aiPromptFallback"

const today = () => new Date().toISOString().slice(0, 10)

const cached = [
  {
    id: "cached",
    name: "Cached",
    url: "https://cached.example.com",
    inputSelectors: ["textarea"],
    submitSelectors: ["button"],
  },
]
const fetched = [
  {
    id: "fetched",
    url: "https://fetched.example.com",
    inputSelectors: ["textarea"],
    submitSelectors: ["button"],
  },
]

describe("getAiServices cache", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "warn").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const stubFetch = (ok: boolean) => {
    const fetchMock = ok
      ? vi.fn().mockResolvedValue({ ok: true, json: async () => fetched })
      : vi.fn().mockRejectedValue(new Error("offline"))
    vi.stubGlobal("fetch", fetchMock)
    return fetchMock
  }

  it("AC-01: returns today's cache saved by this version without fetching", async () => {
    mockStorage.get.mockResolvedValue({
      aiServices: { date: today(), version: VERSION, services: cached },
    })
    const fetchMock = stubFetch(true)

    expect((await getAiServices())[0].id).toBe("cached")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("AC-02: refetches when today's cache was saved by another version", async () => {
    mockStorage.get.mockResolvedValue({
      aiServices: { date: today(), version: "0.0.0-old", services: cached },
    })
    const fetchMock = stubFetch(true)

    expect((await getAiServices())[0].id).toBe("fetched")
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mockStorage.set).toHaveBeenCalledWith(
      "caches",
      expect.objectContaining({
        aiServices: expect.objectContaining({ version: VERSION }),
      }),
    )
  })

  it("AC-03: refetches when today's cache has no version", async () => {
    mockStorage.get.mockResolvedValue({
      aiServices: { date: today(), services: cached },
    })
    stubFetch(true)

    expect((await getAiServices())[0].id).toBe("fetched")
  })

  it("AC-04: falls back to the bundled list instead of another version's cache when the fetch fails", async () => {
    mockStorage.get.mockResolvedValue({
      aiServices: {
        date: "2000-01-01",
        version: "0.0.0-old",
        services: cached,
      },
    })
    stubFetch(false)

    expect(await getAiServices()).toBe(AI_SERVICES_FALLBACK)
  })

  it("AC-05: uses a stale cache of this version when the fetch fails", async () => {
    mockStorage.get.mockResolvedValue({
      aiServices: { date: "2000-01-01", version: VERSION, services: cached },
    })
    stubFetch(false)

    expect((await getAiServices())[0].id).toBe("cached")
  })
})
