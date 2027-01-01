import { describe, it, expect, vi, afterEach } from "vitest"
import {
  VISUAL_SEARCH_ALL_URLS_ORIGIN,
  hasAllUrlsCapturePermission,
  isCapturePermissionError,
  requestAllUrlsCapturePermission,
  revokeAllUrlsCapturePermission,
} from "../permissions"

describe("visualSearch/permissions", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("checks whether optional <all_urls> permission is granted", async () => {
    const contains = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    vi.stubGlobal("chrome", { permissions: { contains } })

    expect(await hasAllUrlsCapturePermission()).toBe(false)
    expect(await hasAllUrlsCapturePermission()).toBe(true)
    expect(contains).toHaveBeenCalledWith({
      origins: [VISUAL_SEARCH_ALL_URLS_ORIGIN],
    })
  })

  it("requests optional <all_urls> permission and handles denial", async () => {
    const request = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    vi.stubGlobal("chrome", { permissions: { request } })

    expect(await requestAllUrlsCapturePermission()).toBe(false)
    expect(await requestAllUrlsCapturePermission()).toBe(true)
    expect(request).toHaveBeenCalledWith({
      origins: [VISUAL_SEARCH_ALL_URLS_ORIGIN],
    })
  })

  it("revokes optional <all_urls> permission", async () => {
    const remove = vi.fn().mockResolvedValue(true)
    vi.stubGlobal("chrome", { permissions: { remove } })

    expect(await revokeAllUrlsCapturePermission()).toBe(true)
    expect(remove).toHaveBeenCalledWith({
      origins: [VISUAL_SEARCH_ALL_URLS_ORIGIN],
    })
  })

  it("returns false gracefully when chrome.permissions API is unavailable or throws", async () => {
    vi.stubGlobal("chrome", {})
    expect(await hasAllUrlsCapturePermission()).toBe(false)
    expect(await requestAllUrlsCapturePermission()).toBe(false)
    expect(await revokeAllUrlsCapturePermission()).toBe(false)

    vi.stubGlobal("chrome", {
      permissions: {
        contains: vi.fn().mockRejectedValue(new Error("boom")),
        request: vi.fn().mockRejectedValue(new Error("boom")),
        remove: vi.fn().mockRejectedValue(new Error("boom")),
      },
    })
    expect(await hasAllUrlsCapturePermission()).toBe(false)
    expect(await requestAllUrlsCapturePermission()).toBe(false)
    expect(await revokeAllUrlsCapturePermission()).toBe(false)
  })

  it("detects Chromium captureVisibleTab permission errors accurately", () => {
    expect(
      isCapturePermissionError(
        "Either the '<all_urls>' or 'activeTab' permission is required.",
      ),
    ).toBe(true)
    expect(
      isCapturePermissionError("activeTab permission is required"),
    ).toBe(true)
    expect(isCapturePermissionError("Network error")).toBe(false)
  })
})
