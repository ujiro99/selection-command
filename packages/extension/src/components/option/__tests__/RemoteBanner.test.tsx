import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react"
import { RemoteBanner, cover } from "../RemoteBanner"
import { sendEvent } from "@/services/analytics"
import { getCachedBanners, loadBanners, dismissBanner } from "@/services/banner"
import type { ResolvedBanner } from "@/services/banner"

vi.mock("@/services/i18n", () => ({
  getUILanguage: () => "en",
  t: (key: string) => key,
}))

vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {
    BANNER_IMPRESSION: "banner_impression",
    BANNER_CLICK: "banner_click",
    BANNER_DISMISS: "banner_dismiss",
  },
  sendEvent: vi.fn(),
}))

vi.mock("@/services/banner", () => ({
  getCachedBanners: vi.fn(() => []),
  loadBanners: vi.fn(),
  dismissBanner: vi.fn(),
}))

const mockGetCachedBanners = vi.mocked(getCachedBanners)
const mockLoadBanners = vi.mocked(loadBanners)
const mockDismissBanner = vi.mocked(dismissBanner)
const mockSendEvent = vi.mocked(sendEvent)

const banner: ResolvedBanner = {
  id: "ph-launch",
  anchor: "#anchor",
  placement: "bottom",
  offset: { x: 0, y: 0 },
  width: 300,
  dismissible: true,
  image: "https://ujiro99.github.io/selection-command/banners/en.png",
  url: "https://example.com/",
  alt: "Launch banner",
}

const renderBanner = async () => {
  render(<RemoteBanner />)
  // Let loadBanners() resolve.
  await act(async () => {})
}

describe("RemoteBanner", () => {
  let anchor: HTMLElement

  beforeEach(() => {
    vi.clearAllMocks()
    anchor = document.createElement("section")
    anchor.id = "anchor"
    document.body.appendChild(anchor)
  })

  afterEach(() => {
    anchor.remove()
  })

  it("RB-01: shows the banner linking to its url with UTM params", async () => {
    mockLoadBanners.mockResolvedValue([banner])
    await renderBanner()

    const img = screen.getByAltText("Launch banner")
    expect(img.getAttribute("src")).toBe(banner.image)
    // Hidden until the image is loaded.
    expect(screen.queryByRole("link")).toBeNull()
    fireEvent.load(img)
    const href = new URL(screen.getByRole("link").getAttribute("href")!)
    expect(href.origin + href.pathname).toBe("https://example.com/")
    expect(href.searchParams.get("utm_medium")).toBe("banner")
    expect(href.searchParams.get("utm_campaign")).toBe("ph-launch")
  })

  it("RB-02: shows nothing when the anchor is missing", async () => {
    mockLoadBanners.mockResolvedValue([{ ...banner, anchor: "#missing" }])
    await renderBanner()

    expect(screen.queryByAltText("Launch banner")).toBeNull()
  })

  it("RB-03: shows the banner once the anchor appears", async () => {
    anchor.remove()
    mockLoadBanners.mockResolvedValue([banner])
    await renderBanner()
    expect(screen.queryByAltText("Launch banner")).toBeNull()

    await act(async () => {
      document.body.appendChild(anchor)
    })

    expect(screen.getByAltText("Launch banner")).toBeTruthy()
  })

  it("RB-14: renders in the sticky container of the anchor", async () => {
    const sticky = document.createElement("div")
    sticky.style.position = "sticky"
    document.body.appendChild(sticky)
    sticky.appendChild(anchor)
    mockLoadBanners.mockResolvedValue([banner])
    await renderBanner()

    const elm = screen.getByAltText("Launch banner").closest("[data-banner-id]")
    expect(elm?.parentElement).toBe(sticky)
    cleanup()
    sticky.remove()
  })

  it("RB-04: shows nothing for an invalid anchor selector", async () => {
    mockLoadBanners.mockResolvedValue([{ ...banner, anchor: "#[" }])
    await renderBanner()

    expect(screen.queryByAltText("Launch banner")).toBeNull()
  })

  it("RB-05: sends an impression once the image loads, and clicks", async () => {
    mockLoadBanners.mockResolvedValue([banner])
    await renderBanner()

    expect(mockSendEvent).not.toHaveBeenCalled()
    fireEvent.load(screen.getByAltText("Launch banner"))
    fireEvent.load(screen.getByAltText("Launch banner"))
    fireEvent.click(screen.getByRole("link"))

    expect(mockSendEvent.mock.calls.map((c) => c[0])).toEqual([
      "banner_impression",
      "banner_click",
    ])
    expect(mockSendEvent.mock.calls[0][1]).toEqual({ event_label: "ph-launch" })
  })

  it("RB-06: closes and remembers the banner", async () => {
    mockLoadBanners.mockResolvedValue([banner])
    await renderBanner()
    fireEvent.load(screen.getByAltText("Launch banner"))

    fireEvent.click(screen.getByRole("button", { name: "Close banner" }))

    expect(screen.queryByAltText("Launch banner")).toBeNull()
    expect(mockDismissBanner).toHaveBeenCalledWith("ph-launch")
    expect(mockSendEvent).toHaveBeenCalledWith(
      "banner_dismiss",
      { event_label: "ph-launch" },
      expect.anything(),
    )
  })

  it("RB-07: has no close button when not dismissible", async () => {
    mockLoadBanners.mockResolvedValue([{ ...banner, dismissible: false }])
    await renderBanner()

    expect(screen.queryByRole("button", { name: "Close banner" })).toBeNull()
  })
})

describe("RemoteBanner with a cached banner", () => {
  const cover: ResolvedBanner = { ...banner, placement: "cover" }
  let anchor: HTMLElement

  beforeEach(() => {
    vi.clearAllMocks()
    anchor = document.createElement("section")
    anchor.id = "anchor"
    document.body.appendChild(anchor)
  })

  afterEach(() => {
    vi.useRealTimers()
    anchor.remove()
  })

  it("RB-09: shows it before the fetch and hides the anchor until the image loads", async () => {
    mockGetCachedBanners.mockReturnValueOnce([cover])
    mockLoadBanners.mockReturnValue(new Promise(() => {}))
    await renderBanner()

    const img = screen.getByAltText("Launch banner")
    expect(anchor.style.visibility).toBe("hidden")
    fireEvent.load(img)
    expect(anchor.style.visibility).toBe("")
  })

  it("RB-10: shows the anchor again when the image fails to load", async () => {
    mockGetCachedBanners.mockReturnValueOnce([cover])
    mockLoadBanners.mockResolvedValue([cover])
    await renderBanner()

    fireEvent.error(screen.getByAltText("Launch banner"))
    expect(anchor.style.visibility).toBe("")
  })

  it("RB-11: shows the anchor again when the image takes too long", async () => {
    vi.useFakeTimers()
    mockGetCachedBanners.mockReturnValueOnce([cover])
    mockLoadBanners.mockResolvedValue([cover])
    await renderBanner()

    expect(anchor.style.visibility).toBe("hidden")
    vi.advanceTimersByTime(1000)
    expect(anchor.style.visibility).toBe("")
  })

  it("RB-12: removes it when it was taken down", async () => {
    mockGetCachedBanners.mockReturnValueOnce([cover])
    mockLoadBanners.mockResolvedValue([])
    await renderBanner()

    expect(screen.queryByAltText("Launch banner")).toBeNull()
    expect(anchor.style.visibility).toBe("")
  })

  it("RB-13: does not hide the anchor for a newly fetched banner", async () => {
    mockLoadBanners.mockResolvedValue([cover])
    await renderBanner()

    expect(screen.getByAltText("Launch banner")).toBeTruthy()
    expect(anchor.style.visibility).toBe("")
  })
})

describe("cover middleware", () => {
  it("RB-08: puts the banner at the anchor's top-left, whatever its size", () => {
    const state = {
      x: 0,
      y: 0,
      rects: {
        reference: { x: 40, y: 120, width: 300, height: 200 },
        // Height 0: the image has not loaded yet.
        floating: { x: 0, y: 0, width: 300, height: 0 },
      },
    } as unknown as Parameters<typeof cover.fn>[0]
    expect(cover.fn(state)).toEqual({ x: 40, y: 120 })
  })
})
