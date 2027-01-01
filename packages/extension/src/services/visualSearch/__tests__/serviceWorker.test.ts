import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { OPEN_MODE } from "@/const"
import {
  clearAllCaptures,
  storeCapture,
  getCapture,
  storeSnapshot,
  consumeSnapshot,
} from "../captureCache"
import {
  handleDiscardVisualCapture,
  handleExecuteVisualSearch,
  handleExecuteVisualSearchFromSnapshot,
  handlePreOpenVisualSearchSidePanel,
} from "../serviceWorker"
import * as captureModule from "../capture"
import { __test as sidePanelPreOpenTest } from "@/services/sidePanelPreOpen"
import { GoogleLensProvider, GoogleLensError } from "../providers/googleLens"
import * as chromeService from "@/services/chrome"
import * as sidePanelSupport from "@/services/sidePanelSupport"
import { Ipc } from "@/services/ipc"
import type { VisualSearchCommand } from "@/types"

const makeCommand = (
  openMode: VisualSearchCommand["visualSearchOption"]["openMode"] = OPEN_MODE.SIDE_PANEL,
): VisualSearchCommand => ({
  id: "vs-lens-1",
  title: "Google Lens",
  iconUrl: "https://example.com/lens.png",
  openMode: OPEN_MODE.VISUAL_SEARCH,
  visualSearchOption: {
    provider: "googleLens",
    openMode,
  },
})

const flush = () => new Promise((r) => setTimeout(r, 10))

describe("visualSearch/serviceWorker integration", () => {
  const setOptionsMock = vi.fn().mockResolvedValue(undefined)
  const openMock = vi.fn().mockResolvedValue(undefined)
  const sendTabSpy = vi.fn().mockResolvedValue(true)

  beforeEach(() => {
    clearAllCaptures()
    setOptionsMock.mockReset().mockResolvedValue(undefined)
    openMock.mockReset().mockResolvedValue(undefined)
    sendTabSpy.mockReset().mockResolvedValue(true)

    vi.stubGlobal("chrome", {
      sidePanel: {
        setOptions: setOptionsMock,
        open: openMock,
      },
    })
    vi.spyOn(sidePanelSupport, "isSidePanelSupported").mockReturnValue(true)
    vi.spyOn(Ipc, "sendTab").mockImplementation(sendTabSpy)
    vi.spyOn(chromeService, "closeSidePanel").mockResolvedValue(undefined)
    vi.spyOn(chromeService, "openTab").mockResolvedValue({
      tabId: 5,
      clipboardText: "",
    })
  })

  afterEach(() => {
    clearAllCaptures()
    sidePanelPreOpenTest.resetPreOpenedSidePanels()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("opens side panel synchronously, uploads cached crop, and navigates to Lens results", async () => {
    const resultUrl = "https://www.google.com/search?vsrid=ok&udm=26"
    const searchSpy = vi
      .spyOn(GoogleLensProvider, "searchByBlob")
      .mockResolvedValue(resultUrl)

    const cached = storeCapture({
      tabId: 12,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 100,
      height: 100,
      region: { x: 0, y: 0, width: 100, height: 100 },
    })

    const response = vi.fn()
    const keepOpen = handleExecuteVisualSearch(
      { command: makeCommand(OPEN_MODE.SIDE_PANEL), captureId: cached.captureId },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )

    // Synchronous user-gesture preservation: open() must be called BEFORE any await.
    expect(keepOpen).toBe(true)
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith({ tabId: 12 })
    expect(setOptionsMock).toHaveBeenCalledTimes(1)

    await flush()
    expect(searchSpy).toHaveBeenCalledTimes(1)
    expect(setOptionsMock).toHaveBeenLastCalledWith({
      tabId: 12,
      path: resultUrl,
      enabled: true,
    })
    expect(response).toHaveBeenCalledWith({ ok: true })
    // Capture is consumed (one-shot)
    expect(getCapture(cached.captureId, 12)).toBeNull()
  })

  it("handles missing/expired capture gracefully and closes pre-opened side panel", async () => {
    const response = vi.fn()
    handleExecuteVisualSearch(
      {
        command: makeCommand(OPEN_MODE.SIDE_PANEL),
        captureId: "vs-capture-expired",
      },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(chromeService.closeSidePanel).toHaveBeenCalledWith(12)
    expect(sendTabSpy).toHaveBeenCalledWith(
      12,
      "showToast",
      expect.objectContaining({ title: "Visual Search" }),
    )
    expect(response).toHaveBeenCalledWith({
      ok: false,
      error: "Capture missing or expired.",
    })
  })

  it("handles provider failure gracefully with toast and side-panel close", async () => {
    vi.spyOn(GoogleLensProvider, "searchByBlob").mockRejectedValue(
      new GoogleLensError(
        "CAPTCHA_REQUIRED",
        "Google returned a verification challenge (/sorry).",
      ),
    )

    const cached = storeCapture({
      tabId: 12,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 50,
      height: 50,
      region: { x: 0, y: 0, width: 50, height: 50 },
    })

    const response = vi.fn()
    handleExecuteVisualSearch(
      { command: makeCommand(OPEN_MODE.SIDE_PANEL), captureId: cached.captureId },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(chromeService.closeSidePanel).toHaveBeenCalledWith(12)
    expect(sendTabSpy).toHaveBeenCalledWith(
      12,
      "showToast",
      expect.objectContaining({
        title: "Visual Search",
        description: "Google returned a verification challenge (/sorry).",
      }),
    )
    expect(response).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false }),
    )
  })

  it("opens result in a new tab when visualSearchOption.openMode is TAB", async () => {
    const resultUrl = "https://www.google.com/search?vsrid=tab&udm=26"
    vi.spyOn(GoogleLensProvider, "searchByBlob").mockResolvedValue(resultUrl)

    const cached = storeCapture({
      tabId: 12,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 50,
      height: 50,
      region: { x: 0, y: 0, width: 50, height: 50 },
    })

    const response = vi.fn()
    handleExecuteVisualSearch(
      { command: makeCommand(OPEN_MODE.TAB), captureId: cached.captureId },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(openMock).not.toHaveBeenCalled()
    expect(chromeService.openTab).toHaveBeenCalledWith({
      url: resultUrl,
      active: true,
    })
    expect(response).toHaveBeenCalledWith({ ok: true })
  })

  it("discards tab captures on discardVisualCapture", () => {
    const cached = storeCapture({
      tabId: 12,
      blob: new Blob([new Uint8Array([1])], { type: "image/png" }),
      width: 20,
      height: 20,
      region: { x: 0, y: 0, width: 20, height: 20 },
    })
    const response = vi.fn()
    handleDiscardVisualCapture(
      {},
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )
    expect(getCapture(cached.captureId, 12)).toBeNull()
    expect(response).toHaveBeenCalledWith(true)
  })

  it("pre-opens the side panel synchronously and skips reopening on execute", async () => {
    const resultUrl = "https://www.google.com/search?vsrid=preopen&udm=26"
    vi.spyOn(GoogleLensProvider, "searchByBlob").mockResolvedValue(resultUrl)

    const preOpenResp = vi.fn()
    const preOpenKeepAlive = handlePreOpenVisualSearchSidePanel(
      undefined,
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      preOpenResp,
    )
    expect(preOpenKeepAlive).toBe(false)
    expect(preOpenResp).toHaveBeenCalledWith(true)
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith({ tabId: 12 })

    const cached = storeCapture({
      tabId: 12,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 80,
      height: 80,
      region: { x: 0, y: 0, width: 80, height: 80 },
    })

    const execResp = vi.fn()
    handleExecuteVisualSearch(
      { command: makeCommand(OPEN_MODE.SIDE_PANEL), captureId: cached.captureId },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      execResp,
    )

    await flush()
    // Should NOT call sidePanel.open() a second time since it was pre-opened
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(setOptionsMock).toHaveBeenLastCalledWith({
      tabId: 12,
      path: resultUrl,
      enabled: true,
    })
    expect(execResp).toHaveBeenCalledWith({ ok: true })
  })

  it("cancels a pre-opened side panel when discardVisualCapture passes cancelPreOpen", () => {
    handlePreOpenVisualSearchSidePanel(
      undefined,
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      vi.fn(),
    )
    expect(openMock).toHaveBeenCalledTimes(1)

    const response = vi.fn()
    handleDiscardVisualCapture(
      { cancelPreOpen: true },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )
    expect(chromeService.closeSidePanel).toHaveBeenCalledWith(
      12,
      expect.any(Function),
    )
    expect(response).toHaveBeenCalledWith(true)
  })

  it("opens side panel synchronously on pointerup snapshot execution, crops pre-resize coords, and navigates", async () => {
    const resultUrl = "https://www.google.com/search?vsrid=snap&udm=26"
    const croppedBlob = new Blob([new Uint8Array([4, 5, 6])], {
      type: "image/png",
    })
    const cropSpy = vi
      .spyOn(captureModule, "cropDataUrlToBlob")
      .mockResolvedValue({ blob: croppedBlob, width: 120, height: 80 })
    const searchSpy = vi
      .spyOn(GoogleLensProvider, "searchByBlob")
      .mockResolvedValue(resultUrl)

    const snap = storeSnapshot({
      tabId: 12,
      dataUrl: "data:image/png;base64,AAA=",
    })

    const response = vi.fn()
    const keepOpen = handleExecuteVisualSearchFromSnapshot(
      {
        command: makeCommand(OPEN_MODE.SIDE_PANEL),
        snapshotId: snap.snapshotId,
        region: { x: 10, y: 20, width: 120, height: 80 },
        viewport: { innerWidth: 1024, innerHeight: 720, devicePixelRatio: 1 },
      },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )

    expect(keepOpen).toBe(true)
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith({ tabId: 12 })

    await flush()
    expect(cropSpy).toHaveBeenCalledWith(
      "data:image/png;base64,AAA=",
      { x: 10, y: 20, width: 120, height: 80 },
      { innerWidth: 1024, innerHeight: 720, devicePixelRatio: 1 },
    )
    expect(searchSpy).toHaveBeenCalledWith(croppedBlob)
    expect(setOptionsMock).toHaveBeenLastCalledWith({
      tabId: 12,
      path: resultUrl,
      enabled: true,
    })
    expect(response).toHaveBeenCalledWith({ ok: true })
    expect(consumeSnapshot(snap.snapshotId, 12)).toBeNull()
  })

  it("closes side panel and toasts when snapshot is missing or expired", async () => {
    const response = vi.fn()
    handleExecuteVisualSearchFromSnapshot(
      {
        command: makeCommand(OPEN_MODE.SIDE_PANEL),
        snapshotId: "vs-snapshot-missing",
        region: { x: 10, y: 20, width: 120, height: 80 },
        viewport: { innerWidth: 1024, innerHeight: 720, devicePixelRatio: 1 },
      },
      { tab: { id: 12 } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(chromeService.closeSidePanel).toHaveBeenCalledWith(12)
    expect(sendTabSpy).toHaveBeenCalledWith(
      12,
      "showToast",
      expect.objectContaining({ title: "Visual Search" }),
    )
    expect(response).toHaveBeenCalledWith({
      ok: false,
      error: "Snapshot missing or expired.",
    })
  })

  it("cancels any stale pre-open timer when handleExecuteVisualSearchFromSnapshot opens the side panel", async () => {
    vi.useFakeTimers()
    try {
      const resultUrl = "https://www.google.com/search?vsrid=stale&udm=26"
      vi.spyOn(captureModule, "cropDataUrlToBlob").mockResolvedValue({
        blob: new Blob([new Uint8Array([1, 2])], { type: "image/png" }),
        width: 80,
        height: 60,
      })
      vi.spyOn(GoogleLensProvider, "searchByBlob").mockResolvedValue(resultUrl)

      // Simulate an earlier pre-open that armed the 30s auto-close timer.
      handlePreOpenVisualSearchSidePanel(
        undefined,
        { tab: { id: 12 } } as chrome.runtime.MessageSender,
        vi.fn(),
      )
      vi.mocked(chromeService.closeSidePanel).mockClear()

      const snap = storeSnapshot({
        tabId: 12,
        dataUrl: "data:image/png;base64,AAA=",
      })
      const response = vi.fn()
      handleExecuteVisualSearchFromSnapshot(
        {
          command: makeCommand(OPEN_MODE.SIDE_PANEL),
          snapshotId: snap.snapshotId,
          region: { x: 0, y: 0, width: 80, height: 60 },
          viewport: { innerWidth: 1024, innerHeight: 720, devicePixelRatio: 1 },
        },
        { tab: { id: 12 } } as chrome.runtime.MessageSender,
        response,
      )

      await vi.advanceTimersByTimeAsync(sidePanelPreOpenTest.PRE_OPEN_TIMEOUT_MS + 5_000)

      expect(chromeService.closeSidePanel).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith({ ok: true })
    } finally {
      vi.useRealTimers()
    }
  })
})
