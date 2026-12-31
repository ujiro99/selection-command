import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  OPEN_MODE,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_OPEN_MODE,
  SelectorType,
} from "@/const"
import {
  commandSupportsInput,
  commandUsesRegionCapture,
  pageActionUsesCapturedImage,
  pageActionUsesSelectedText,
} from "@/lib/commandGuards"
import {
  enqueuePendingSidePanelAction,
  removePendingSidePanelAction,
} from "@/services/pageAction/serviceWorker-sidePanel"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { INSERT, toInsertTemplate } from "@/services/pageAction/insertSymbols"
import { clearAllCaptures, storeSnapshot } from "../captureCache"
import * as captureModule from "../capture"
import { handleExecuteVisualSearchFromSnapshot } from "../serviceWorker"
import * as chromeService from "@/services/chrome"
import * as sidePanelSupport from "@/services/sidePanelSupport"
import { Ipc } from "@/services/ipc"
import type { PageActionCommand } from "@/types"

const openAndRunMock = vi.fn((_param: unknown, _sender: unknown, resp: (res: boolean) => void) => {
  resp(true)
  return true
})
vi.mock("@/services/pageAction/serviceWorker", () => ({
  openAndRun: (param: unknown, sender: unknown, resp: (res: boolean) => void) =>
    openAndRunMock(param, sender, resp),
}))

const makeCapturedImagePageAction = (
  openMode: PAGE_ACTION_OPEN_MODE = PAGE_ACTION_OPEN_MODE.TAB,
  extraSteps: PageActionCommand["pageActionOption"]["steps"] = [],
): PageActionCommand => ({
  id: "pa-img-1",
  title: "Upload Region to Site",
  iconUrl: "https://example.com/icon.png",
  openMode: OPEN_MODE.PAGE_ACTION,
  pageActionOption: {
    startUrl: "https://dest.example/upload",
    openMode,
    steps: [
      {
        id: "step-1",
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.filePaste,
          label: "Paste 1",
          selector: "#input-1",
          selectorType: SelectorType.css,
          value: toInsertTemplate(INSERT.CAPTURED_IMAGE),
          fileName: "region.png",
          fileType: "image/png",
        },
      },
      ...extraSteps,
    ],
  },
})

const makeTextOnlyPageAction = (): PageActionCommand => ({
  id: "pa-text-1",
  title: "Text Action",
  iconUrl: "https://example.com/icon.png",
  openMode: OPEN_MODE.PAGE_ACTION,
  pageActionOption: {
    startUrl: "https://dest.example/search",
    openMode: PAGE_ACTION_OPEN_MODE.TAB,
    steps: [
      {
        id: "step-1",
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.input,
          label: "Query",
          selector: "#q",
          selectorType: SelectorType.css,
          value: toInsertTemplate(INSERT.SELECTED_TEXT),
        },
      },
    ],
  },
})

const flush = () => new Promise((r) => setTimeout(r, 20))

describe("Region-capture bridge for CapturedImage Page Actions", () => {
  beforeEach(() => {
    clearAllCaptures()
    openAndRunMock.mockClear()
    vi.stubGlobal("chrome", {
      sidePanel: {
        setOptions: vi.fn().mockResolvedValue(undefined),
        open: vi.fn().mockResolvedValue(undefined),
      },
      storage: {
        session: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    })
    vi.spyOn(sidePanelSupport, "isSidePanelSupported").mockReturnValue(true)
    vi.spyOn(chromeService, "closeSidePanel").mockResolvedValue(undefined)
    vi.spyOn(Ipc, "sendTab").mockResolvedValue(true)
  })

  afterEach(() => {
    clearAllCaptures()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("detects Page Action commands using {{CapturedImage}} and ignores text-only ones", () => {
    const imgCmd = makeCapturedImagePageAction()
    const textCmd = makeTextOnlyPageAction()

    expect(pageActionUsesCapturedImage(imgCmd)).toBe(true)
    expect(commandUsesRegionCapture(imgCmd)).toBe(true)
    expect(commandSupportsInput(imgCmd, "region")).toBe(true)

    expect(pageActionUsesCapturedImage(textCmd)).toBe(false)
    expect(commandUsesRegionCapture(textCmd)).toBe(false)
    expect(commandSupportsInput(textCmd, "region")).toBe(false)
  })

  it("executes a CapturedImage Page Action via openAndRun with encoded runtime image (multiple filePaste steps preserved)", async () => {
    const secondPaste: PageActionCommand["pageActionOption"]["steps"][number] = {
      id: "step-2",
      delayMs: 0,
      skipRenderWait: false,
      param: {
        type: PAGE_ACTION_EVENT.filePaste,
        label: "Paste 2",
        selector: "#input-2",
        selectorType: SelectorType.css,
        value: toInsertTemplate(INSERT.CAPTURED_IMAGE),
        fileName: "region.png",
        fileType: "image/png",
      },
    }
    const cmd = makeCapturedImagePageAction(PAGE_ACTION_OPEN_MODE.TAB, [
      secondPaste,
    ])
    const encoded = {
      dataUrl: "data:image/png;base64,iVBORw0KGgo=",
      fileName: "captured-region.png",
      fileType: "image/png",
    }
    vi.spyOn(captureModule, "cropDataUrlToBlob").mockResolvedValue({
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 64,
      height: 64,
    })
    vi.spyOn(captureModule, "encodeBlobForSessionImage").mockResolvedValue(
      encoded,
    )

    const snap = storeSnapshot({ tabId: 9, dataUrl: "data:image/png;base64,AA==" })
    const response = vi.fn()

    handleExecuteVisualSearchFromSnapshot(
      {
        command: cmd,
        snapshotId: snap.snapshotId,
        region: { x: 0, y: 0, width: 64, height: 64 },
        viewport: { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 },
      },
      { tab: { id: 9, url: "https://source.example" } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(openAndRunMock).toHaveBeenCalledTimes(1)
    const callArg = openAndRunMock.mock.calls[0][0] as {
      capturedImage: unknown
      steps: unknown[]
      openMode: unknown
    }
    expect(callArg.capturedImage).toEqual(encoded)
    expect(callArg.steps).toHaveLength(2)
    expect(callArg.openMode).toBe(PAGE_ACTION_OPEN_MODE.TAB)
    expect(response).toHaveBeenCalledWith({ ok: true })
  })

  it("surfaces explicit IMAGE_TOO_LARGE error instead of silently discarding captured image", async () => {
    const cmd = makeCapturedImagePageAction(PAGE_ACTION_OPEN_MODE.SIDE_PANEL)
    vi.spyOn(captureModule, "cropDataUrlToBlob").mockResolvedValue({
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 2000,
      height: 2000,
    })
    vi.spyOn(captureModule, "encodeBlobForSessionImage").mockRejectedValue(
      new captureModule.VisualSearchCaptureError(
        "IMAGE_TOO_LARGE",
        "Captured region exceeds the 6 MB session size limit. Please select a smaller region.",
      ),
    )

    const snap = storeSnapshot({ tabId: 9, dataUrl: "data:image/png;base64,AA==" })
    const response = vi.fn()

    handleExecuteVisualSearchFromSnapshot(
      {
        command: cmd,
        snapshotId: snap.snapshotId,
        region: { x: 0, y: 0, width: 500, height: 500 },
        viewport: { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 2 },
      },
      { tab: { id: 9, url: "https://source.example" } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(chromeService.closeSidePanel).toHaveBeenCalledWith(9)
    expect(Ipc.sendTab).toHaveBeenCalledWith(
      9,
      "showToast",
      expect.objectContaining({
        description: expect.stringContaining("6 MB"),
      }),
    )
    expect(response).toHaveBeenCalledWith({
      ok: false,
      error: expect.stringContaining("6 MB"),
    })
  })

  it("preserves original SelectedText, selectionFromClipboard, and pageUrl alongside CapturedImage", async () => {
    const cmd = makeCapturedImagePageAction(PAGE_ACTION_OPEN_MODE.TAB, [
      {
        id: "step-text",
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.input,
          label: "Prompt",
          selector: "#prompt",
          selectorType: SelectorType.css,
          value: toInsertTemplate(INSERT.SELECTED_TEXT),
        },
      },
    ])
    const encoded = {
      dataUrl: "data:image/png;base64,iVBORw0KGgo=",
      fileName: "captured-region.png",
      fileType: "image/png",
    }
    vi.spyOn(captureModule, "cropDataUrlToBlob").mockResolvedValue({
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      width: 64,
      height: 64,
    })
    vi.spyOn(captureModule, "encodeBlobForSessionImage").mockResolvedValue(
      encoded,
    )

    const snap = storeSnapshot({ tabId: 9, dataUrl: "data:image/png;base64,AA==" })
    const response = vi.fn()

    handleExecuteVisualSearchFromSnapshot(
      {
        command: cmd,
        snapshotId: snap.snapshotId,
        region: { x: 0, y: 0, width: 64, height: 64 },
        viewport: { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 },
        selectedText: "Explain this diagram",
        pageUrl: "https://origin.example/article",
      },
      { tab: { id: 9, url: "https://fallback.example" } } as chrome.runtime.MessageSender,
      response,
    )

    await flush()
    expect(openAndRunMock).toHaveBeenCalledTimes(1)
    const callArg = openAndRunMock.mock.calls[0][0] as {
      selectedText: string
      srcUrl: string
      capturedImage: unknown
    }
    expect(callArg.selectedText).toBe("Explain this diagram")
    expect(callArg.srcUrl).toBe("https://origin.example/article")
    expect(callArg.capturedImage).toEqual(encoded)
    expect(response).toHaveBeenCalledWith({ ok: true })
  })

  it("detects Page Actions using both SelectedText and CapturedImage", () => {
    const both = makeCapturedImagePageAction(PAGE_ACTION_OPEN_MODE.TAB, [
      {
        id: "step-text",
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.input,
          label: "Prompt",
          selector: "#prompt",
          selectorType: SelectorType.css,
          value: toInsertTemplate(INSERT.SELECTED_TEXT),
        },
      },
    ])
    expect(pageActionUsesCapturedImage(both)).toBe(true)
    expect(pageActionUsesSelectedText(both)).toBe(true)
    expect(pageActionUsesSelectedText(makeCapturedImagePageAction())).toBe(false)
  })

  it("queues concurrent side-panel pending actions without silently overwriting", async () => {
    const mem: Record<string, unknown> = {}
    vi.spyOn(Storage, "get").mockImplementation(
      async (key) => (mem[key] ?? null) as never,
    )
    vi.spyOn(Storage, "set").mockImplementation(async (key, val) => {
      mem[key] = val
      return true
    })

    const a = {
      url: "https://site-a.example/upload",
      steps: makeCapturedImagePageAction().pageActionOption.steps,
      selectedText: "first",
      srcUrl: "",
      clipboardText: "",
    }
    const b = {
      url: "https://site-b.example/upload",
      steps: makeCapturedImagePageAction().pageActionOption.steps,
      selectedText: "second",
      srcUrl: "",
      clipboardText: "",
    }

    await Promise.all([
      enqueuePendingSidePanelAction(a),
      enqueuePendingSidePanelAction(b),
    ])
    const queued = mem[SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING] as Array<{
      url: string
      createdAt?: number
    }>
    expect(queued).toHaveLength(2)
    expect(queued[0].url).toBe(a.url)
    expect(queued[1].url).toBe(b.url)
    expect(typeof queued[0].createdAt).toBe("number")

    await removePendingSidePanelAction(a)
    expect(
      (mem[SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING] as { url: string }).url,
    ).toBe(b.url)

    // Expired entry (>60s old) is pruned automatically on next enqueue.
    const expired = { ...a, createdAt: Date.now() - 120_000 }
    mem[SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING] = expired
    await enqueuePendingSidePanelAction(b)
    expect(
      (mem[SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING] as { url: string }).url,
    ).toBe(b.url)
  })
})
