import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { clearAllCaptures, getCapture } from "../captureCache"
import {
  __test as captureTest,
  captureAndCropRegion,
  VisualSearchCaptureError,
} from "../capture"

describe("visualSearch/capture", () => {
  const queryMock = vi.fn()
  const captureVisibleTabMock = vi.fn()
  const drawImageMock = vi.fn()
  const closeMock = vi.fn()

  beforeEach(() => {
    clearAllCaptures()
    captureTest.reset()
    queryMock.mockReset()
    captureVisibleTabMock.mockReset()
    drawImageMock.mockReset()
    closeMock.mockReset()

    queryMock.mockResolvedValue([{ id: 42 }])
    captureVisibleTabMock.mockResolvedValue("data:image/png;base64,AA==")

    vi.stubGlobal("chrome", {
      tabs: {
        query: queryMock,
        captureVisibleTab: captureVisibleTabMock,
      },
    })

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      blob: async () => new Blob([new Uint8Array([1, 2])], { type: "image/png" }),
    } as Response)

    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({
        width: 2000,
        height: 1600,
        close: closeMock,
      }),
    )

    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        width: number
        height: number
        constructor(width: number, height: number) {
          this.width = width
          this.height = height
        }
        getContext() {
          return { drawImage: drawImageMock }
        }
        async convertToBlob() {
          return new Blob([new Uint8Array([9, 8, 7])], { type: "image/png" })
        }
      },
    )
  })

  afterEach(() => {
    clearAllCaptures()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("captures, crops using bitmap ratio, closes bitmap, and caches result", async () => {
    const cached = await captureAndCropRegion({
      tabId: 42,
      windowId: 7,
      region: { x: 10, y: 20, width: 100, height: 50 },
      viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 2 },
    })

    expect(captureVisibleTabMock).toHaveBeenCalledWith(7, {
      format: "jpeg",
      quality: 92,
    })
    expect(drawImageMock).toHaveBeenCalledWith(
      expect.anything(),
      20,
      40,
      200,
      100,
      0,
      0,
      200,
      100,
    )
    expect(closeMock).toHaveBeenCalledTimes(1)
    expect(cached.width).toBe(200)
    expect(cached.height).toBe(100)
    expect(getCapture(cached.captureId, 42)?.captureId).toBe(cached.captureId)
  })

  it("rejects tiny regions without invoking captureVisibleTab", async () => {
    await expect(
      captureAndCropRegion({
        tabId: 42,
        windowId: 7,
        region: { x: 0, y: 0, width: 4, height: 4 },
        viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
      }),
    ).rejects.toMatchObject({ code: "INVALID_REGION" })
    expect(captureVisibleTabMock).not.toHaveBeenCalled()
  })

  it("rejects concurrent capture calls with CAPTURE_IN_PROGRESS", async () => {
    let resolveCapture!: (url: string) => void
    captureVisibleTabMock.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveCapture = resolve
      }),
    )

    const first = captureAndCropRegion({
      tabId: 42,
      windowId: 7,
      region: { x: 0, y: 0, width: 50, height: 50 },
      viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
    })

    await Promise.resolve()

    await expect(
      captureAndCropRegion({
        tabId: 42,
        windowId: 7,
        region: { x: 0, y: 0, width: 50, height: 50 },
        viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
      }),
    ).rejects.toMatchObject({ code: "CAPTURE_IN_PROGRESS" })

    resolveCapture("data:image/png;base64,AA==")
    await first
  })

  it("aborts with TAB_CHANGED when active tab switches before capture", async () => {
    queryMock.mockResolvedValue([{ id: 99 }])
    await expect(
      captureAndCropRegion({
        tabId: 42,
        windowId: 7,
        region: { x: 0, y: 0, width: 50, height: 50 },
        viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
      }),
    ).rejects.toBeInstanceOf(VisualSearchCaptureError)
    expect(captureVisibleTabMock).not.toHaveBeenCalled()
  })

  it("aborts with TAB_CHANGED when active tab switches during capture", async () => {
    queryMock
      .mockResolvedValueOnce([{ id: 42 }])
      .mockResolvedValueOnce([{ id: 42 }])
      .mockResolvedValueOnce([{ id: 99 }])

    await expect(
      captureAndCropRegion({
        tabId: 42,
        windowId: 7,
        region: { x: 0, y: 0, width: 50, height: 50 },
        viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
      }),
    ).rejects.toMatchObject({ code: "TAB_CHANGED" })
  })

  it("maps Chromium missing activeTab/<all_urls> error to PERMISSION_REQUIRED", async () => {
    captureVisibleTabMock.mockRejectedValue(
      new Error("Either the '<all_urls>' or 'activeTab' permission is required."),
    )

    await expect(
      captureAndCropRegion({
        tabId: 42,
        windowId: 7,
        region: { x: 0, y: 0, width: 50, height: 50 },
        viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
      }),
    ).rejects.toMatchObject({ code: "PERMISSION_REQUIRED" })
  })

  it("does not block capture when optional <all_urls> is false (activeTab grant still works)", async () => {
    const containsMock = vi.fn().mockResolvedValue(false)
    vi.stubGlobal("chrome", {
      tabs: {
        query: queryMock,
        captureVisibleTab: captureVisibleTabMock,
      },
      permissions: {
        contains: containsMock,
      },
    })

    const cached = await captureAndCropRegion({
      tabId: 42,
      windowId: 7,
      region: { x: 10, y: 20, width: 100, height: 50 },
      viewport: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 2 },
    })

    expect(captureVisibleTabMock).toHaveBeenCalledTimes(1)
    expect(cached.width).toBe(200)
    expect(cached.height).toBe(100)
  })
})
