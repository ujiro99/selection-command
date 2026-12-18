import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

import { HUB_URL } from "@/const"
import {
  resolveImageUrl,
  fetchBannerConfig,
  isBannerActive,
  selectBanners,
  dismissBanner,
  getCachedBanners,
  BANNERS_CACHE_KEY,
  DISMISSED_BANNERS_KEY,
} from "../banner"
import { normalizeBanner, type Banner } from "@shared"

const rawBanner = {
  id: "ph-launch",
  enabled: true,
  anchor: "#commands",
  placement: "right-start",
  offset: { x: 4, y: 8 },
  content: {
    en: {
      image: "/banners/en.png",
      imageDark: "/banners/en-dark.png",
      url: "https://example.com/",
      alt: "English",
    },
    ja: {
      image: "/banners/ja.png",
      url: "https://example.com/ja",
      alt: "Japanese",
    },
  },
}
const banner = normalizeBanner(rawBanner) as Banner

const baseOptions = {
  now: new Date("2026-12-20T12:00:00Z"),
  version: "1.6.0",
  uiLanguage: "en",
  dismissed: [] as string[],
}

const readLocal = (key: string) =>
  JSON.parse(localStorage.getItem(key) ?? "null")
const writeLocal = (key: string, value: unknown) =>
  localStorage.setItem(key, JSON.stringify(value))

const mockFetch = (impl: () => Promise<unknown>) => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(impl))
}

describe("resolveImageUrl", () => {
  it("BNR-01: resolves a path under the pages site", () => {
    expect(resolveImageUrl("/banners/a.png")).toBe(`${HUB_URL}/banners/a.png`)
  })

  it.each(["@evil.example.com/a.png", ".evil.example.com/a.png", "/../a.png"])(
    "BNR-02: rejects %s even if validation was bypassed",
    (path) => {
      expect(resolveImageUrl(path)).toBeNull()
    },
  )
})

describe("isBannerActive", () => {
  it("BNR-10: shows an enabled banner", () => {
    expect(isBannerActive(banner, baseOptions)).toBe(true)
  })

  it("BNR-11: hides a disabled or dismissed banner", () => {
    expect(isBannerActive({ ...banner, enabled: false }, baseOptions)).toBe(
      false,
    )
    expect(
      isBannerActive(banner, { ...baseOptions, dismissed: ["ph-launch"] }),
    ).toBe(false)
  })

  it("BNR-12: shows the banner only within its period", () => {
    const timed = {
      ...banner,
      startAt: "2026-12-20T08:00:00Z",
      endAt: "2026-12-21T08:00:00Z",
    }
    const at = (iso: string) =>
      isBannerActive(timed, { ...baseOptions, now: new Date(iso) })
    expect(at("2026-12-20T07:59:59Z")).toBe(false)
    expect(at("2026-12-20T08:00:00Z")).toBe(true)
    expect(at("2026-12-21T07:59:59Z")).toBe(true)
    expect(at("2026-12-21T08:00:00Z")).toBe(false)
  })

  it("BNR-13: honors minVersion and maxVersion", () => {
    const ranged = { ...banner, minVersion: "1.6.0", maxVersion: "1.6.2" }
    const on = (version: string) =>
      isBannerActive(ranged, { ...baseOptions, version })
    expect(on("1.5.9")).toBe(false)
    expect(on("1.6.0")).toBe(true)
    expect(on("1.6.2")).toBe(true)
    expect(on("1.7.0")).toBe(false)
  })
})

describe("selectBanners", () => {
  it("BNR-20: resolves the content for the UI language", () => {
    const [ja] = selectBanners(
      { banners: [banner] },
      { ...baseOptions, uiLanguage: "ja" },
    )
    expect(ja).toEqual({
      id: "ph-launch",
      anchor: "#commands",
      placement: "right-start",
      offset: { x: 4, y: 8 },
      width: 300,
      dismissible: true,
      image: `${HUB_URL}/banners/ja.png`,
      url: "https://example.com/ja",
      alt: "Japanese",
    })
  })

  it("BNR-21: falls back to English for an unsupported language", () => {
    const [de] = selectBanners(
      { banners: [banner] },
      { ...baseOptions, uiLanguage: "de" },
    )
    expect(de.alt).toBe("English")
    expect(de.imageDark).toBe(`${HUB_URL}/banners/en-dark.png`)
  })

  it("BNR-22: skips inactive banners", () => {
    expect(
      selectBanners({ banners: [{ ...banner, enabled: false }] }, baseOptions),
    ).toEqual([])
  })
})

describe("fetchBannerConfig", () => {
  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(console, "warn").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("BNR-30: caches and returns the validated remote config", async () => {
    mockFetch(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ banners: [rawBanner, { id: "broken" }] }),
    }))

    const config = await fetchBannerConfig()

    expect(config).toEqual({ banners: [banner] })
    expect(readLocal(BANNERS_CACHE_KEY)).toEqual(config)
  })

  it("BNR-31: returns the cached config when the fetch fails", async () => {
    mockFetch(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    writeLocal(BANNERS_CACHE_KEY, { banners: [rawBanner] })

    await expect(fetchBannerConfig()).resolves.toEqual({ banners: [banner] })
    expect(readLocal(BANNERS_CACHE_KEY)).toEqual({ banners: [rawBanner] })
  })

  it("BNR-32: returns no banners without network or cache", async () => {
    mockFetch(async () => {
      throw new TypeError("Failed to fetch")
    })

    await expect(fetchBannerConfig()).resolves.toEqual({ banners: [] })
  })
})

describe("dismissBanner", () => {
  beforeEach(() => localStorage.clear())

  it("BNR-40: appends the id once", () => {
    writeLocal(DISMISSED_BANNERS_KEY, ["old"])
    dismissBanner("ph-launch")
    dismissBanner("ph-launch")
    expect(readLocal(DISMISSED_BANNERS_KEY)).toEqual(["old", "ph-launch"])
  })
})

describe("getCachedBanners", () => {
  beforeEach(() => localStorage.clear())

  it("BNR-50: returns the cached banners until they are dismissed", () => {
    writeLocal(BANNERS_CACHE_KEY, { banners: [rawBanner] })
    expect(getCachedBanners("en").map((b) => b.id)).toEqual(["ph-launch"])

    dismissBanner("ph-launch")
    expect(getCachedBanners("en")).toEqual([])
  })

  it("BNR-51: returns nothing without a usable cache", () => {
    expect(getCachedBanners("en")).toEqual([])
    localStorage.setItem(BANNERS_CACHE_KEY, "{broken")
    expect(getCachedBanners("en")).toEqual([])
  })
})
