import { describe, it, expect, vi, beforeEach } from "vitest"
import {
  setupServiceWorkerTestEnvironment,
  mockStorage,
  mockReadClipboard,
} from "./serviceWorker-setup"
import {
  handleSidePanelConnect,
  handleSidePanelOpened,
  registerSidePanelTab,
  registerSidePanelHostTab,
  unregisterSidePanelHostTab,
  isSidePanelHostTab,
  resetSidePanelState,
} from "../serviceWorker-sidePanel"

import { IpcNoReplyError, PortReply } from "@/services/ipc"
import { SESSION_STORAGE_KEY } from "@/services/storage"

// Setup test environment (applies vi.mock calls from serviceWorker-setup.ts)
setupServiceWorkerTestEnvironment()

beforeEach(() => {
  resetSidePanelState()
})

// -------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------

type MockPort = {
  sender: { origin?: string; tab?: { id?: number } }
  postMessage: ReturnType<typeof vi.fn>
  onMessage: {
    addListener: ReturnType<typeof vi.fn>
    removeListener: ReturnType<typeof vi.fn>
  }
  onDisconnect: {
    addListener: ReturnType<typeof vi.fn>
    removeListener: ReturnType<typeof vi.fn>
  }
}

const createMockPort = (origin?: string): MockPort => ({
  sender: origin ? { origin, tab: undefined } : { tab: { id: 123 } },
  postMessage: vi.fn(),
  onMessage: {
    addListener: vi.fn(),
    removeListener: vi.fn(),
  },
  onDisconnect: {
    addListener: vi.fn(),
    removeListener: vi.fn(),
  },
})

const PENDING_URL = "https://chatgpt.com"
const TAB_ID = 42

const createPendingAction = () => ({
  url: PENDING_URL,
  steps: [
    { id: "step-1", param: { type: "input", value: "hello" }, delayMs: 0 },
    { id: "step-end", param: { type: "end" }, delayMs: 0 },
  ],
  selectedText: "test",
  srcUrl: "https://example.com",
  clipboardText: "",
})

// -------------------------------------------------------------------------
// Tests
// -------------------------------------------------------------------------

describe("serviceWorker.ts - Side Panel Host Tabs", () => {
  const HOST_TABS_KEY = SESSION_STORAGE_KEY.SIDE_PANEL_HOST_TABS

  it("SPH-01: 正常系: 登録したタブはサイドパネルのタブと判定され、session storage に保存される", async () => {
    mockStorage.get.mockResolvedValue([])

    await registerSidePanelHostTab(100)

    expect(await isSidePanelHostTab(100)).toBe(true)
    expect(await isSidePanelHostTab(101)).toBe(false)
    expect(mockStorage.set).toHaveBeenCalledWith(HOST_TABS_KEY, [100])
  })

  it("SPH-02: 正常系: Service Worker 再起動後も session storage から読み込む", async () => {
    mockStorage.get.mockResolvedValue([200])

    expect(await isSidePanelHostTab(200)).toBe(true)
  })

  it("SPH-03: 正常系: 登録を解除したタブはサイドパネルのタブと判定されない", async () => {
    mockStorage.get.mockResolvedValue([300, 301])

    await unregisterSidePanelHostTab(300)

    expect(await isSidePanelHostTab(300)).toBe(false)
    expect(await isSidePanelHostTab(301)).toBe(true)
    expect(mockStorage.set).toHaveBeenLastCalledWith(HOST_TABS_KEY, [301])
  })

  it("SPH-04: 正常系: 未登録のタブの解除では保存しない", async () => {
    mockStorage.get.mockResolvedValue([])
    mockStorage.set.mockClear()

    await unregisterSidePanelHostTab(999)

    expect(mockStorage.set).not.toHaveBeenCalled()
  })

  it("SPH-05: 異常系: 読み込みに失敗しても未登録として扱う", async () => {
    mockStorage.get.mockRejectedValue(new Error("failed"))

    expect(await isSidePanelHostTab(100)).toBe(false)
  })
})

describe("serviceWorker.ts - Side Panel Connection", () => {
  describe("handleSidePanelConnect()", () => {
    it("SP-01: Registers a disconnect listener on the port when tabId is queued", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValue(null)

      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)

      expect(port.onDisconnect.addListener).toHaveBeenCalledTimes(1)
    })

    it("SP-02: Clears the retained port when disconnect fires", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValue(null)

      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)

      // Port should be retained; handleSidePanelOpened with no pending action
      // should not throw
      await expect(handleSidePanelOpened()).resolves.toBeUndefined()

      // Simulate disconnect
      const disconnectCallback = port.onDisconnect.addListener.mock.calls[0][0]
      disconnectCallback()

      // After disconnect, handleSidePanelOpened should do nothing (port removed from map)
      // We verify this by checking Storage.get is NOT called a second time
      const getCallCountBefore = mockStorage.get.mock.calls.length
      await handleSidePanelOpened()
      expect(mockStorage.get.mock.calls.length).toBe(getCallCountBefore)
    })

    it("SP-03: Does nothing when port has no origin", async () => {
      const port = createMockPort()
      port.sender = {} // no origin, no tab

      await handleSidePanelConnect(port as any)

      // Storage.get should not be called since origin is missing
      expect(mockStorage.get).not.toHaveBeenCalled()
    })

    it("SP-04: Does nothing when there is no pending action in storage", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValue(null)

      await handleSidePanelConnect(port as any)

      expect(mockStorage.get).toHaveBeenCalledWith("pa_side_panel_pending")
      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(port.postMessage).not.toHaveBeenCalled()
    })

    it("SP-05: Does nothing when pending action has no steps", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValue({
        url: PENDING_URL,
        steps: [],
        selectedText: "",
        srcUrl: "",
      })

      await handleSidePanelConnect(port as any)

      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(port.postMessage).not.toHaveBeenCalled()
    })

    it("SP-06: Does nothing when pending action URL origin does not match port origin", async () => {
      const port = createMockPort("https://gemini.google.com")
      mockStorage.get.mockResolvedValue(createPendingAction()) // URL is chatgpt.com

      await handleSidePanelConnect(port as any)

      // Origins differ → should not clear storage or run via port
      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(port.postMessage).not.toHaveBeenCalled()
    })

    it("SP-07: Does nothing when pending action URL is malformed", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValue({
        url: "not-a-valid-url",
        steps: [{ id: "s", param: { type: "click" }, delayMs: 0 }],
        selectedText: "",
        srcUrl: "",
      })

      await handleSidePanelConnect(port as any)

      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(port.postMessage).not.toHaveBeenCalled()
    })

    it("SP-08: Clears storage and posts first step when origins match", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = createPendingAction()
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)

      await handleSidePanelConnect(port as any)

      // Pending action should be cleared
      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_side_panel_pending",
        null,
      )

      // runViaPort posts the first step via the port
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: pending.steps[0],
            selectedText: pending.selectedText,
            srcUrl: pending.srcUrl,
          }),
        }),
      )
    })

    it("SP-08b: Omits pageHtml/selectionHtml from the message when the step is not filePaste", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = {
        ...createPendingAction(),
        pageHtml: "<html>big page</html>",
        selectionHtml: "<span>selection</span>",
      }
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)

      await handleSidePanelConnect(port as any)

      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: pending.steps[0],
            pageHtml: undefined,
            selectionHtml: undefined,
          }),
        }),
      )
    })

    it("SP-08c: Includes pageHtml/selectionHtml in the message when the step is filePaste", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = {
        ...createPendingAction(),
        steps: [
          {
            id: "step-1",
            param: { type: "filePaste", value: "hello" },
            delayMs: 0,
          },
          { id: "step-end", param: { type: "end" }, delayMs: 0 },
        ],
        pageHtml: "<html>big page</html>",
        selectionHtml: "<span>selection</span>",
      }
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)

      await handleSidePanelConnect(port as any)

      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: pending.steps[0],
            pageHtml: "<html>big page</html>",
            selectionHtml: "<span>selection</span>",
          }),
        }),
      )
    })

    it("SP-08d: Includes userVariables in the message when provided in pending action", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = {
        ...createPendingAction(),
        userVariables: [{ name: "myVar", value: "myVal" }],
      }
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)

      await handleSidePanelConnect(port as any)

      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: pending.steps[0],
            userVariables: [{ name: "myVar", value: "myVal" }],
          }),
        }),
      )
    })

    it("SP-12: Does not call readClipboard when the pending action does not need the clipboard", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = {
        ...createPendingAction(),
        selectionFromClipboard: false,
        clipboardForSteps: false,
      }
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)

      await handleSidePanelConnect(port as any)

      expect(mockReadClipboard).not.toHaveBeenCalled()
    })

    it("SP-17: Reuses the clipboard text read when the side panel opened", async () => {
      const port = createMockPort("https://chatgpt.com")
      registerSidePanelTab(TAB_ID, "https://chatgpt.com/?q=copied", "copied")
      mockStorage.get.mockResolvedValue({
        ...createPendingAction(),
        selectionFromClipboard: true,
      })
      mockStorage.set.mockResolvedValue(undefined)

      await handleSidePanelConnect(port as any)

      expect(mockReadClipboard).not.toHaveBeenCalled()
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            selectedText: "copied",
            clipboardText: "copied",
          }),
        }),
      )
    })

    it("SP-18: Reads the clipboard again when the text was read for another origin", async () => {
      const port = createMockPort("https://chatgpt.com")
      registerSidePanelTab(TAB_ID, "https://gemini.google.com/?q=old", "old")
      mockStorage.get.mockResolvedValue({
        ...createPendingAction(),
        selectionFromClipboard: true,
      })
      mockStorage.set.mockResolvedValue(undefined)
      mockReadClipboard.mockResolvedValue({ clipboardText: "new" })

      await handleSidePanelConnect(port as any)

      expect(mockReadClipboard).toHaveBeenCalledTimes(1)
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          param: expect.objectContaining({ selectedText: "new" }),
        }),
      )
    })

    it("SP-19: Uses the opened clipboard text only once and only shortly after opening", async () => {
      vi.useFakeTimers()
      try {
        const pending = { ...createPendingAction(), clipboardForSteps: true }
        mockStorage.get.mockResolvedValue(pending)
        mockStorage.set.mockResolvedValue(undefined)
        mockReadClipboard.mockResolvedValue({ clipboardText: "read" })

        registerSidePanelTab(TAB_ID, PENDING_URL, "opened")
        vi.advanceTimersByTime(10_001)
        await handleSidePanelConnect(createMockPort(PENDING_URL) as any)
        expect(mockReadClipboard).toHaveBeenCalledTimes(1)

        registerSidePanelTab(TAB_ID, PENDING_URL, "opened")
        await handleSidePanelConnect(createMockPort(PENDING_URL) as any)
        await handleSidePanelConnect(createMockPort(PENDING_URL) as any)
        // The first connection used the opened text, the second read again.
        expect(mockReadClipboard).toHaveBeenCalledTimes(2)
      } finally {
        vi.useRealTimers()
      }
    })

    it("SP-13: Reads clipboard from service worker context when the steps use the clipboard", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = {
        ...createPendingAction(),
        clipboardForSteps: true,
        clipboardText: "",
      }
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)
      mockReadClipboard.mockResolvedValue({
        clipboardText: "clipboard content",
      })

      await handleSidePanelConnect(port as any)

      expect(mockReadClipboard).toHaveBeenCalledTimes(1)

      // The step should be posted with the clipboard text from service worker
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            selectedText: "test",
            clipboardText: "clipboard content",
          }),
        }),
      )
    })

    it("SP-13-b: Uses the clipboard text as selectedText when selectionFromClipboard is true", async () => {
      const port = createMockPort("https://chatgpt.com")
      const pending = {
        ...createPendingAction(),
        selectedText: "",
        selectionFromClipboard: true,
        clipboardText: "",
      }
      mockStorage.get.mockResolvedValue(pending)
      mockStorage.set.mockResolvedValue(undefined)
      mockReadClipboard.mockResolvedValue({
        clipboardText: "clipboard content",
      })

      await handleSidePanelConnect(port as any)

      expect(mockReadClipboard).toHaveBeenCalledTimes(1)
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            selectedText: "clipboard content",
            clipboardText: "clipboard content",
          }),
        }),
      )
    })
  })

  describe("step replies", () => {
    const connectAndGetStep = async () => {
      const port = createMockPort(PENDING_URL)
      mockStorage.get.mockResolvedValue(createPendingAction())
      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)
      await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledTimes(1))
      const { id } = port.postMessage.mock.calls[0][0]
      const onMsg = port.onMessage.addListener.mock.calls[0][0]
      return { port, id, onMsg }
    }

    it("SP-16: Stops the run with an error when the step gets a no-reply", async () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {})
      const { port, id, onMsg } = await connectAndGetStep()

      onMsg({ command: PortReply.noReply, id })

      await vi.waitFor(() =>
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          "Side panel page action step error:",
          expect.any(IpcNoReplyError),
        ),
      )
      expect(port.onMessage.removeListener).toHaveBeenCalledWith(onMsg)
      expect(port.postMessage).toHaveBeenCalledTimes(1)
      consoleErrorSpy.mockRestore()
    })

    it("SP-17: Ignores a no-reply for another step", async () => {
      const { port, id, onMsg } = await connectAndGetStep()

      onMsg({ command: PortReply.noReply, id: `${id}-other` })

      expect(port.onMessage.removeListener).not.toHaveBeenCalled()
    })

    it("SP-18: Runs the next step after a response", async () => {
      const { port, id, onMsg } = await connectAndGetStep()

      onMsg({ command: PortReply.response, id, result: { result: true } })

      await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledTimes(2))
    })
  })

  describe("deferred clear", () => {
    it("SP-19: Moves the clear to the next input step when the step defers it", async () => {
      const port = createMockPort(PENDING_URL)
      mockStorage.get.mockResolvedValue({
        ...createPendingAction(),
        steps: [
          {
            id: "select",
            param: { type: "input", value: "gpt", clearBeforeIfPossible: true },
            delayMs: 0,
          },
          { id: "text", param: { type: "input", value: "hi" }, delayMs: 0 },
          { id: "step-end", param: { type: "end" }, delayMs: 0 },
        ],
      })
      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)
      await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledTimes(1))
      const first = port.postMessage.mock.calls[0][0]
      const onMsg = port.onMessage.addListener.mock.calls[0][0]

      onMsg({
        command: PortReply.response,
        id: first.id,
        result: { result: true, clearDeferred: true },
      })

      await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledTimes(2))
      const second = port.postMessage.mock.calls[1][0]
      expect(second.param.step.id).toBe("text")
      expect(second.param.step.param.clearBeforeIfPossible).toBe(true)
    })
  })

  describe("handleSidePanelOpened()", () => {
    it("SP-09: Does nothing when no side panel port is retained (after disconnect)", async () => {
      // Connect a port then simulate disconnect to ensure port is removed from map
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValue(null)

      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)

      // Simulate disconnect to clear the retained port
      const disconnectCallback = port.onDisconnect.addListener.mock.calls[0][0]
      disconnectCallback()

      // After disconnect, handleSidePanelOpened should do nothing
      vi.clearAllMocks()
      await handleSidePanelOpened()

      expect(mockStorage.get).not.toHaveBeenCalled()
    })

    it("SP-10: Sends navigate step via retained port without clearing storage", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValueOnce(null) // First call: no pending during connect

      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)

      // Now simulate a pending action that arrives after connect
      const pending = createPendingAction()
      mockStorage.get.mockResolvedValue(pending)

      await handleSidePanelOpened()

      // Storage must NOT be cleared — the original steps remain for runPendingSidePanelAction
      expect(mockStorage.set).not.toHaveBeenCalled()

      // A navigate step for the pending URL is sent to trigger a page reload
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: expect.objectContaining({
              param: expect.objectContaining({
                type: "navigate",
                url: pending.url,
              }),
            }),
          }),
        }),
      )
    })

    it("SP-11: Sends navigate step even when pending action URL differs from retained port origin", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValueOnce(null) // No pending during connect

      registerSidePanelTab(TAB_ID, PENDING_URL)
      await handleSidePanelConnect(port as any)

      // Pending action for a different service — navigate should still be sent
      const targetUrl = "https://gemini.google.com"
      mockStorage.get.mockResolvedValue({
        url: targetUrl,
        steps: [{ id: "s", param: { type: "click" }, delayMs: 0 }],
        selectedText: "",
        srcUrl: "",
        clipboardText: "",
      })

      await handleSidePanelOpened()

      // Storage must NOT be cleared
      expect(mockStorage.set).not.toHaveBeenCalled()

      // Navigate step sent to the target URL regardless of origin
      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: expect.objectContaining({
              param: expect.objectContaining({
                type: "navigate",
                url: targetUrl,
              }),
            }),
          }),
        }),
      )
    })

    it("SP-16: Navigates to the registered URL when %s took the clipboard text", async () => {
      const port = createMockPort("https://chatgpt.com")
      mockStorage.get.mockResolvedValueOnce(null) // No pending during connect

      // The URL resolved with the clipboard text when the side panel opened.
      const resolvedUrl = "https://chatgpt.com/?q=from+clipboard"
      registerSidePanelTab(TAB_ID, resolvedUrl)
      await handleSidePanelConnect(port as any)

      mockStorage.get.mockResolvedValue({
        ...createPendingAction(),
        // The clipboard text is not known when the pending action is stored.
        url: "https://chatgpt.com/?q=",
        selectionFromClipboard: true,
      })

      await handleSidePanelOpened()

      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            step: expect.objectContaining({
              param: expect.objectContaining({
                type: "navigate",
                url: resolvedUrl,
              }),
            }),
          }),
        }),
      )
    })

    it("SP-15: Passes userVariables when handleSidePanelOpened navigates", async () => {
      const port = createMockPort("https://chatgpt.com")
      const tabId = 42
      registerSidePanelTab(tabId, "https://chatgpt.com")
      await handleSidePanelConnect(port as any)

      const targetUrl = "https://gemini.google.com"
      mockStorage.get.mockResolvedValue({
        url: targetUrl,
        steps: [{ id: "s", param: { type: "click" }, delayMs: 0 }],
        selectedText: "test selection",
        srcUrl: "https://src.example.com",
        clipboardText: "test clipboard",
        userVariables: [{ name: "var1", value: "val1" }],
      })

      await handleSidePanelOpened()

      expect(port.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          command: "execPageAction",
          param: expect.objectContaining({
            userVariables: [{ name: "var1", value: "val1" }],
          }),
        }),
      )
    })
  })
})
