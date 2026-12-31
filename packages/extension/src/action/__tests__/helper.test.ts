import { describe, it, expect, vi, beforeEach } from "vitest"
import {
  navigateSidePanel,
  openSidePanel,
  closeSidePanel,
  sidePanelClosed,
  sidePanelRelayFallback,
  registerSidePanelHostTab,
  execApi,
} from "../helper"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import {
  openSidePanel as _openSidePanel,
  closeSidePanel as _closeSidePanel,
  updateSidePanelUrl,
  setSidePanelUrlDirectly,
  readClipboard,
} from "@/services/chrome"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { incrementCommandExecutionCount } from "@/services/commandMetrics"
import {
  registerSidePanelTab,
  registerSidePanelHostTab as _registerSidePanelHostTab,
} from "@/services/pageAction/serviceWorker-sidePanel"
import { isSidePanelSupported } from "@/services/sidePanelSupport"
import {
  preOpenSidePanel,
  __test as sidePanelPreOpenTest,
} from "@/services/sidePanelPreOpen"

// Mock dependencies
vi.mock("@/services/serviceWorkerData", () => ({
  ServiceWorkerData: {
    get: vi.fn(),
    update: vi.fn(),
    ready: vi.fn(),
  },
}))

vi.mock("@/services/pageAction/serviceWorker-sidePanel", () => ({
  registerSidePanelTab: vi.fn(),
  registerSidePanelHostTab: vi.fn(),
}))

vi.mock("@/services/chrome", () => ({
  openSidePanel: vi.fn(),
  closeSidePanel: vi.fn(),
  updateSidePanelUrl: vi.fn(),
  setSidePanelUrlDirectly: vi.fn(),
  readClipboard: vi.fn(),
}))

vi.mock("@/services/settings/enhancedSettings", () => ({
  enhancedSettings: {
    get: vi.fn(),
  },
}))

vi.mock("@/services/sidePanelSupport", () => ({
  isSidePanelSupported: vi.fn(() => true),
  getSidePanelEvent: vi.fn(() => undefined),
}))

vi.mock("@/services/commandMetrics", () => ({
  incrementCommandExecutionCount: vi.fn().mockResolvedValue(undefined),
}))

describe("helper", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(ServiceWorkerData.ready).mockResolvedValue(undefined)
    sidePanelPreOpenTest.resetPreOpenedSidePanels()
  })

  describe("navigateSidePanel", () => {
    it("NSP-01: Should return false when tabId is null", () => {
      const param = { url: "https://example.com", tabId: null }
      const sender = {} as any

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)
    })

    it("NSP-02: Should return false for invalid URL", () => {
      const param = { url: "not-a-valid-url", tabId: 123 }
      const sender = {} as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId: 123, isLinkCommand: false }],
      } as any)

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)
    })

    it("NSP-03: Should return false for javascript: protocol", () => {
      const param = { url: "javascript:alert('test')", tabId: 123 }
      const sender = {} as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId: 123, isLinkCommand: false }],
      } as any)

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)
    })

    it("NSP-04: Should return false for data: protocol", () => {
      const param = { url: "data:text/html,<h1>Test</h1>", tabId: 123 }
      const sender = {} as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId: 123, isLinkCommand: false }],
      } as any)

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)
    })

    it.each(["vbscript:msgbox(1)", "file:///etc/passwd", "chrome://settings"])(
      "NSP-11: Should return false for a non-web URL: %s",
      (url) => {
        const param = { url, tabId: 123 }
        const sender = {} as any

        vi.mocked(ServiceWorkerData.get).mockReturnValue({
          sidePanelTabs: [{ tabId: 123, isLinkCommand: false }],
        } as any)

        const result = navigateSidePanel(param, sender)

        expect(result).toBe(false)
        expect(ServiceWorkerData.ready).not.toHaveBeenCalled()
      },
    )

    it("NSP-05: Should return false when tab is not in sidePanelTabs", async () => {
      const param = { url: "https://example.com", tabId: 123 }
      const sender = {} as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [
          { tabId: 456, isLinkCommand: false },
          { tabId: 789, isLinkCommand: false },
        ], // Different tab IDs
      } as any)
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)
      await vi.waitFor(() => {
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          "[navigateSidePanel] Tab is not in sidePanelTabs:",
          123,
        )
      })
      expect(updateSidePanelUrl).not.toHaveBeenCalled()

      consoleWarnSpy.mockRestore()
    })

    it("NSP-06: Should update URL when all conditions are met", async () => {
      const tabId = 123
      const url = "https://example.com"
      const param = { url, tabId }
      const sender = {} as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
        sidePanelUrls: {},
      } as any)

      vi.mocked(updateSidePanelUrl).mockResolvedValue(undefined)
      vi.mocked(ServiceWorkerData.update).mockResolvedValue(true)

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)

      // Wait for async operations
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(updateSidePanelUrl).toHaveBeenCalledWith({ url, tabId })
    })

    it("NSP-07: Should handle updateSidePanelUrl errors gracefully", async () => {
      const tabId = 123
      const url = "https://example.com"
      const param = { url, tabId }
      const sender = {} as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
        sidePanelUrls: {},
      } as any)

      vi.mocked(updateSidePanelUrl).mockRejectedValue(
        new Error("Update failed"),
      )

      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {})

      const result = navigateSidePanel(param, sender)

      expect(result).toBe(false)

      // Wait for async operations
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "[navigateSidePanel] Error:",
        expect.any(Error),
      )

      consoleErrorSpy.mockRestore()
    })

    it("NSP-08: Should update ServiceWorkerData.sidePanelUrls after successful URL update", async () => {
      const tabId = 123
      const url = "https://example.com"
      const param = { url, tabId }
      const sender = {} as any

      const mockData = {
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
        sidePanelUrls: {},
      } as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue(mockData)

      vi.mocked(updateSidePanelUrl).mockResolvedValue(undefined)
      vi.mocked(ServiceWorkerData.update).mockImplementation((updater) => {
        if (typeof updater === "function") {
          const result = updater(mockData)
          expect(result.sidePanelUrls?.[tabId]).toBe(url)
        }
        return Promise.resolve(true)
      })

      navigateSidePanel(param, sender)

      // Wait for async operations
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(ServiceWorkerData.update).toHaveBeenCalledWith(
        expect.any(Function),
      )
    })

    it("NSP-09: Should check sidePanelTabs only after ServiceWorkerData is ready", async () => {
      const tabId = 123
      const url = "https://example.com"
      let resolveReady!: () => void
      vi.mocked(ServiceWorkerData.ready).mockReturnValue(
        new Promise<void>((resolve) => {
          resolveReady = resolve
        }),
      )
      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
        sidePanelUrls: {},
      } as unknown as ServiceWorkerData)
      vi.mocked(updateSidePanelUrl).mockResolvedValue(undefined)
      vi.mocked(ServiceWorkerData.update).mockResolvedValue(true)

      navigateSidePanel({ url, tabId }, {} as chrome.runtime.MessageSender)
      await Promise.resolve()
      expect(ServiceWorkerData.get).not.toHaveBeenCalled()
      expect(updateSidePanelUrl).not.toHaveBeenCalled()

      resolveReady()

      await vi.waitFor(() => {
        expect(updateSidePanelUrl).toHaveBeenCalledWith({ url, tabId })
      })
    })

    it("NSP-10: Should return false without updating when side panel API is not supported", async () => {
      vi.mocked(isSidePanelSupported).mockReturnValueOnce(false)
      const consoleDebugSpy = vi
        .spyOn(console, "debug")
        .mockImplementation(() => {})

      const result = navigateSidePanel(
        { url: "https://example.com", tabId: 123 },
        {} as chrome.runtime.MessageSender,
      )

      expect(result).toBe(false)
      expect(ServiceWorkerData.ready).not.toHaveBeenCalled()
      expect(updateSidePanelUrl).not.toHaveBeenCalled()

      consoleDebugSpy.mockRestore()
    })
  })

  describe("openSidePanel", () => {
    it("OSP-01: Should use sender.tab.id when available", async () => {
      const tabId = 123
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()
      const mockServiceWorkerData = { sidePanelTabs: [] } as any

      vi.mocked(_openSidePanel).mockResolvedValue({ tabId } as any)
      vi.mocked(incrementCommandExecutionCount).mockResolvedValue(undefined)
      vi.mocked(ServiceWorkerData.update).mockImplementation((updater) => {
        if (typeof updater === "function") {
          updater(mockServiceWorkerData)
        }
        return Promise.resolve(true)
      })

      const result = openSidePanel(param, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_openSidePanel).toHaveBeenCalledWith({ ...param, tabId }, false)
    })

    it("OSP-02: Should fall back to serviceWorkerData.activeTabId when sender.tab.id is null", async () => {
      const activeTabId = 456
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = {} as any // No tab.id
      const response = vi.fn()
      const mockServiceWorkerData = { activeTabId, sidePanelTabs: [] } as any

      vi.mocked(ServiceWorkerData.get).mockReturnValue(mockServiceWorkerData)
      vi.mocked(_openSidePanel).mockResolvedValue({ tabId: activeTabId } as any)
      vi.mocked(incrementCommandExecutionCount).mockResolvedValue(undefined)
      vi.mocked(ServiceWorkerData.update).mockImplementation((updater) => {
        if (typeof updater === "function") {
          updater(mockServiceWorkerData)
        }
        return Promise.resolve(true)
      })

      const result = openSidePanel(param, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_openSidePanel).toHaveBeenCalledWith(
        { ...param, tabId: activeTabId },
        false,
      )
      expect(response).toHaveBeenCalledWith(true)
    })

    it("OSP-03: Should respond false when no tab ID is available even after ServiceWorkerData is ready", async () => {
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = {} as any
      const response = vi.fn()

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        activeTabId: null,
        sidePanelTabs: [],
      } as any)

      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      const result = openSidePanel(param, sender, response)

      expect(result).toBe(true)
      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(false)
      })
      expect(ServiceWorkerData.ready).toHaveBeenCalled()
      expect(_openSidePanel).not.toHaveBeenCalled()

      consoleWarnSpy.mockRestore()
    })

    it("OSP-04: Should register tab in ServiceWorkerData.sidePanelTabs with correct isLinkCommand after openSidePanel succeeds", async () => {
      const tabId = 123
      const param = { url: "https://example.com", isLinkCommand: true }
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()
      const mockServiceWorkerData = { sidePanelTabs: [] } as any

      vi.mocked(_openSidePanel).mockResolvedValue({ tabId } as any)
      vi.mocked(incrementCommandExecutionCount).mockResolvedValue(undefined)
      vi.mocked(ServiceWorkerData.update).mockImplementation((updater) => {
        if (typeof updater === "function") {
          const result = updater(mockServiceWorkerData)
          expect(result.sidePanelTabs).toContainEqual({
            tabId,
            isLinkCommand: true,
          })
        }
        return Promise.resolve(true)
      })

      openSidePanel(param, sender, response)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(response).toHaveBeenCalledWith(true)
      expect(ServiceWorkerData.update).toHaveBeenCalledWith(
        expect.any(Function),
      )
    })

    it("OSP-05: Should call response(false) when _openSidePanel rejects", async () => {
      const tabId = 123
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(_openSidePanel).mockRejectedValue(new Error("Panel error"))

      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {})

      openSidePanel(param, sender, response)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(response).toHaveBeenCalledWith(false)

      consoleErrorSpy.mockRestore()
    })
    it("OSP-06: Should open immediately without waiting for ServiceWorkerData when a tab ID is available", () => {
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: 123 } } as chrome.runtime.MessageSender
      const response = vi.fn()

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        activeTabId: null,
        sidePanelTabs: [],
      } as unknown as ServiceWorkerData)
      vi.mocked(_openSidePanel).mockResolvedValue({
        tabId: 123,
      } as unknown as Awaited<ReturnType<typeof _openSidePanel>>)

      openSidePanel(param, sender, response)

      // Called synchronously to keep the user gesture
      expect(_openSidePanel).toHaveBeenCalledWith(
        { ...param, tabId: 123 },
        false,
      )
      expect(ServiceWorkerData.ready).not.toHaveBeenCalled()
    })

    it("OSP-06-a: Should respond false without registering when the side panel was not opened for this command", async () => {
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: 123 } } as chrome.runtime.MessageSender
      const response = vi.fn()

      // A later command replaced the page while the clipboard was read.
      vi.mocked(_openSidePanel).mockResolvedValue({
        tabId: undefined,
      } as unknown as Awaited<ReturnType<typeof _openSidePanel>>)

      openSidePanel(param, sender, response)

      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(false)
      })
      expect(registerSidePanelTab).not.toHaveBeenCalled()
      expect(ServiceWorkerData.update).not.toHaveBeenCalled()
    })

    it("OSP-06-b: Should register the clipboard text read to open the side panel", async () => {
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: 123 } } as chrome.runtime.MessageSender
      const response = vi.fn()

      vi.mocked(ServiceWorkerData.update).mockResolvedValue(true)
      vi.mocked(_openSidePanel).mockResolvedValue({
        tabId: 123,
        url: "https://example.com/?q=copied",
        clipboardText: "copied",
      })

      openSidePanel(param, sender, response)

      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(true)
      })
      expect(registerSidePanelTab).toHaveBeenCalledWith(
        123,
        "https://example.com/?q=copied",
        "copied",
      )
    })

    it("OSP-07: Should wait for ServiceWorkerData and use the loaded activeTabId", async () => {
      const activeTabId = 456
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = {} as chrome.runtime.MessageSender
      const response = vi.fn()
      const loadedData = {
        activeTabId,
        sidePanelTabs: [],
      } as unknown as ServiceWorkerData

      let resolveReady!: () => void
      vi.mocked(ServiceWorkerData.ready).mockReturnValue(
        new Promise<void>((resolve) => {
          resolveReady = resolve
        }),
      )
      // Empty default before the persisted state is loaded
      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        activeTabId: null,
        sidePanelTabs: [],
      } as unknown as ServiceWorkerData)
      vi.mocked(_openSidePanel).mockResolvedValue({
        tabId: activeTabId,
      } as unknown as Awaited<ReturnType<typeof _openSidePanel>>)
      vi.mocked(ServiceWorkerData.update).mockResolvedValue(true)

      openSidePanel(param, sender, response)
      expect(_openSidePanel).not.toHaveBeenCalled()

      vi.mocked(ServiceWorkerData.get).mockReturnValue(loadedData)
      resolveReady()

      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(true)
      })
      expect(_openSidePanel).toHaveBeenCalledWith(
        { ...param, tabId: activeTabId },
        false,
      )
    })

    it("OSP-08: Should respond false when ServiceWorkerData fails to load", async () => {
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = {} as chrome.runtime.MessageSender
      const response = vi.fn()

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        activeTabId: null,
        sidePanelTabs: [],
      } as unknown as ServiceWorkerData)
      vi.mocked(ServiceWorkerData.ready).mockRejectedValue(
        new Error("storage error"),
      )
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {})

      openSidePanel(param, sender, response)

      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(false)
      })
      expect(_openSidePanel).not.toHaveBeenCalled()

      consoleErrorSpy.mockRestore()
    })

    it("OSP-09: Should return false without opening when side panel API is not supported", () => {
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: 123 } } as chrome.runtime.MessageSender
      const response = vi.fn()

      vi.mocked(isSidePanelSupported).mockReturnValueOnce(false)
      const consoleDebugSpy = vi
        .spyOn(console, "debug")
        .mockImplementation(() => {})

      const result = openSidePanel(param, sender, response)

      expect(result).toBe(false)
      expect(response).toHaveBeenCalledWith(false)
      expect(_openSidePanel).not.toHaveBeenCalled()
      expect(ServiceWorkerData.update).not.toHaveBeenCalled()

      consoleDebugSpy.mockRestore()
    })

    it("OSP-10: Should only set the page when the side panel was pre-opened", async () => {
      const tabId = 123
      const param = { url: "https://example.com", isLinkCommand: false }
      const sender = { tab: { id: tabId } } as chrome.runtime.MessageSender
      const response = vi.fn()

      vi.mocked(_openSidePanel).mockResolvedValue({ tabId } as any)
      vi.mocked(ServiceWorkerData.update).mockResolvedValue(true as any)

      preOpenSidePanel(tabId)
      openSidePanel(param, sender, response)

      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(true)
      })
      expect(_openSidePanel).toHaveBeenCalledWith({ ...param, tabId }, true)

      // The pre-opened state is used only once.
      vi.mocked(_openSidePanel).mockClear()
      openSidePanel(param, sender, vi.fn())
      expect(_openSidePanel).toHaveBeenCalledWith({ ...param, tabId }, false)
    })
  })

  describe("closeSidePanel", () => {
    it("CSP-01: Should return false when sender.tab.id is null", () => {
      const sender = {} as any
      const response = vi.fn()

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(false)
      expect(response).not.toHaveBeenCalled()
    })

    it("CSP-02: Should close panel when isLinkCommand=true and linkCommand.sidePanelAutoHide=true", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(enhancedSettings.get).mockResolvedValue({
        linkCommand: { sidePanelAutoHide: true },
        windowOption: { sidePanelAutoHide: false },
      } as any)

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: true }],
      } as any)

      vi.mocked(_closeSidePanel).mockResolvedValue(undefined)

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_closeSidePanel).toHaveBeenCalledWith(tabId)
      expect(response).toHaveBeenCalledWith(true)
    })

    it("CSP-03: Should NOT close panel when isLinkCommand=true and linkCommand.sidePanelAutoHide=false", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(enhancedSettings.get).mockResolvedValue({
        linkCommand: { sidePanelAutoHide: false },
        windowOption: { sidePanelAutoHide: true },
      } as any)

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: true }],
      } as any)

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_closeSidePanel).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith(true)
    })

    it("CSP-04: Should close panel when isLinkCommand=false and windowOption.sidePanelAutoHide=true", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(enhancedSettings.get).mockResolvedValue({
        linkCommand: { sidePanelAutoHide: false },
        windowOption: { sidePanelAutoHide: true },
      } as any)

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
      } as any)

      vi.mocked(_closeSidePanel).mockResolvedValue(undefined)

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_closeSidePanel).toHaveBeenCalledWith(tabId)
      expect(response).toHaveBeenCalledWith(true)
    })

    it("CSP-05: Should NOT close panel when isLinkCommand=false and windowOption.sidePanelAutoHide=false", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(enhancedSettings.get).mockResolvedValue({
        linkCommand: { sidePanelAutoHide: true },
        windowOption: { sidePanelAutoHide: false },
      } as any)

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
      } as any)

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_closeSidePanel).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith(true)
    })

    it("CSP-06: Should call response(true) without closing panel when tab is not in sidePanelTabs", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(enhancedSettings.get).mockResolvedValue({
        linkCommand: { sidePanelAutoHide: true },
        windowOption: { sidePanelAutoHide: true },
      } as any)

      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [], // Tab not found
      } as any)

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(_closeSidePanel).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith(true)
    })

    it("CSP-07: Should call response(false) when enhancedSettings.get() rejects", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as any
      const response = vi.fn()

      vi.mocked(enhancedSettings.get).mockRejectedValue(
        new Error("Settings error"),
      )

      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      const result = closeSidePanel(undefined, sender, response)

      expect(result).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(response).toHaveBeenCalledWith(false)

      consoleWarnSpy.mockRestore()
    })

    it("CSP-08: Should read sidePanelTabs only after ServiceWorkerData is ready", async () => {
      const tabId = 123
      const sender = { tab: { id: tabId } } as chrome.runtime.MessageSender
      const response = vi.fn()
      let resolveReady!: () => void
      vi.mocked(ServiceWorkerData.ready).mockReturnValue(
        new Promise<void>((resolve) => {
          resolveReady = resolve
        }),
      )
      vi.mocked(enhancedSettings.get).mockResolvedValue({
        linkCommand: { sidePanelAutoHide: false },
        windowOption: { sidePanelAutoHide: true },
      } as unknown as Awaited<ReturnType<typeof enhancedSettings.get>>)
      vi.mocked(ServiceWorkerData.get).mockReturnValue({
        sidePanelTabs: [{ tabId, isLinkCommand: false }],
      } as unknown as ServiceWorkerData)
      vi.mocked(_closeSidePanel).mockResolvedValue(undefined)

      closeSidePanel(undefined, sender, response)
      await vi.waitFor(() => {
        expect(ServiceWorkerData.ready).toHaveBeenCalled()
      })
      expect(ServiceWorkerData.get).not.toHaveBeenCalled()

      resolveReady()

      await vi.waitFor(() => {
        expect(response).toHaveBeenCalledWith(true)
      })
      expect(_closeSidePanel).toHaveBeenCalledWith(tabId)
    })
  })

  describe("sidePanelClosed", () => {
    it("SPC-01: Should return early without calling ServiceWorkerData.update when tabId is undefined", async () => {
      await sidePanelClosed(undefined)

      expect(ServiceWorkerData.update).not.toHaveBeenCalled()
    })

    it("SPC-02: Should remove tab from sidePanelTabs and sidePanelUrls when tabId is provided", async () => {
      const tabId = 123
      const mockData = {
        sidePanelTabs: [
          { tabId, isLinkCommand: false },
          { tabId: 456, isLinkCommand: false },
        ],
        sidePanelUrls: {
          [tabId]: "https://example.com",
          456: "https://other.com",
        },
      } as any

      vi.mocked(ServiceWorkerData.update).mockImplementation((updater) => {
        if (typeof updater === "function") {
          const result = updater(mockData)
          expect(result.sidePanelTabs).not.toContainEqual({
            tabId,
            isLinkCommand: false,
          })
          expect(result.sidePanelTabs).toContainEqual({
            tabId: 456,
            isLinkCommand: false,
          })
          expect(result.sidePanelUrls![tabId]).toBeUndefined()
          expect(result.sidePanelUrls![456]).toBe("https://other.com")
        }
        return Promise.resolve(true)
      })

      await sidePanelClosed(tabId)

      expect(ServiceWorkerData.update).toHaveBeenCalledWith(
        expect.any(Function),
      )
    })

    it("SPC-03: Should catch and log warning when ServiceWorkerData.update throws", async () => {
      const tabId = 123

      vi.mocked(ServiceWorkerData.update).mockRejectedValue(
        new Error("Update failed"),
      )

      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      await sidePanelClosed(tabId)

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        "Failed to cleanup side panel:",
        expect.any(Error),
      )

      consoleWarnSpy.mockRestore()
    })
  })

  describe("sidePanelRelayFallback", () => {
    const relaySender = (url: string) =>
      ({
        id: chrome.runtime.id,
        url: chrome.runtime.getURL(url),
      }) as chrome.runtime.MessageSender

    beforeEach(() => {
      vi.mocked(setSidePanelUrlDirectly).mockResolvedValue(undefined)
      vi.mocked(chrome.runtime.getURL).mockImplementation(
        (path: string) => `chrome-extension://${chrome.runtime.id}/${path}`,
      )
    })

    it("HSR-01: 正常系: 中継ページからの要求で URL を直接設定する", () => {
      const result = sidePanelRelayFallback(
        { url: "https://example.com", tabId: 1 },
        relaySender("src/side_panel_relay.html?url=x&tabId=1"),
      )

      expect(result).toBe(false)
      expect(setSidePanelUrlDirectly).toHaveBeenCalledWith({
        url: "https://example.com",
        tabId: 1,
      })
    })

    it("HSR-02: 異常系: 中継ページ以外からの要求は無視する", () => {
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      sidePanelRelayFallback(
        { url: "https://example.com", tabId: 1 },
        { id: chrome.runtime.id, url: "https://evil.example.com/" },
      )

      expect(setSidePanelUrlDirectly).not.toHaveBeenCalled()
      consoleWarnSpy.mockRestore()
    })

    it("HSR-04: 異常系: 他の拡張機能からの要求は無視する", () => {
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      sidePanelRelayFallback(
        { url: "https://example.com", tabId: 1 },
        {
          id: "other-extension-id",
          url: chrome.runtime.getURL("src/side_panel_relay.html"),
        },
      )

      expect(setSidePanelUrlDirectly).not.toHaveBeenCalled()
      consoleWarnSpy.mockRestore()
    })

    it.each([
      ["src/side_panel_relay.html.evil"],
      ["src/side_panel_relay.htmlx?url=x"],
      ["src/other_page.html#src/side_panel_relay.html"],
    ])(
      "HSR-06: 異常系: 中継ページと似たパス (%s) からの要求は無視する",
      (path) => {
        const consoleWarnSpy = vi
          .spyOn(console, "warn")
          .mockImplementation(() => {})

        sidePanelRelayFallback(
          { url: "https://example.com", tabId: 1 },
          relaySender(path),
        )

        expect(setSidePanelUrlDirectly).not.toHaveBeenCalled()
        consoleWarnSpy.mockRestore()
      },
    )

    it.each([[0], [-1], [1.5], [NaN]])(
      "HSR-05: 異常系: tabId が不正 (%s) なら無視する",
      (tabId) => {
        const consoleWarnSpy = vi
          .spyOn(console, "warn")
          .mockImplementation(() => {})

        sidePanelRelayFallback(
          { url: "https://example.com", tabId },
          relaySender("src/side_panel_relay.html"),
        )

        expect(setSidePanelUrlDirectly).not.toHaveBeenCalled()
        consoleWarnSpy.mockRestore()
      },
    )

    it("HSR-03: 異常系: http(s) 以外の URL は無視する", () => {
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})

      sidePanelRelayFallback(
        { url: "javascript:alert(1)", tabId: 1 },
        relaySender("src/side_panel_relay.html"),
      )

      expect(setSidePanelUrlDirectly).not.toHaveBeenCalled()
      consoleWarnSpy.mockRestore()
    })
  })

  describe("registerSidePanelHostTab", () => {
    const relayUrl = (path: string) =>
      `chrome-extension://${chrome.runtime.id}/${path}`

    beforeEach(() => {
      vi.mocked(_registerSidePanelHostTab).mockResolvedValue(undefined)
      vi.mocked(chrome.runtime.getURL).mockImplementation(relayUrl)
    })

    it("HSH-01: 正常系: 中継ページのタブを登録してから応答する", async () => {
      const response = vi.fn()

      const result = registerSidePanelHostTab(
        undefined,
        {
          id: chrome.runtime.id,
          url: relayUrl("src/side_panel_relay.html?url=x&tabId=1"),
          tab: { id: 77 } as chrome.tabs.Tab,
        },
        response,
      )

      expect(result).toBe(true)
      expect(_registerSidePanelHostTab).toHaveBeenCalledWith(77)
      await vi.waitFor(() => expect(response).toHaveBeenCalledWith(true))
    })

    it.each([
      [
        "他のページ",
        {
          id: chrome.runtime.id,
          url: "https://evil.example.com/",
          tab: { id: 77 } as chrome.tabs.Tab,
        },
      ],
      [
        "タブが無い",
        { id: chrome.runtime.id, url: relayUrl("src/side_panel_relay.html") },
      ],
    ])("HSH-02: 異常系: 送信元が不正 (%s) なら登録しない", (_label, sender) => {
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {})
      const response = vi.fn()

      registerSidePanelHostTab(undefined, sender, response)

      expect(_registerSidePanelHostTab).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith(false)
      consoleWarnSpy.mockRestore()
    })
  })

  describe("execApi", () => {
    const param = {
      url: {
        searchUrl: "https://api.example.com/?q=%s",
        selectionText: "text",
      },
      pageUrl: "",
      pageTitle: "",
      fetchOptions: "{}",
      variables: [],
    }

    it("HE-API-01: fetchが失敗しても失敗を応答する", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(new TypeError("Failed to fetch"))
      const response = vi.fn()

      expect(execApi(param, {} as any, response)).toBe(true)

      await vi.waitFor(() =>
        expect(response).toHaveBeenCalledWith({
          ok: false,
          res: "Failed to fetch",
        }),
      )
      fetchSpy.mockRestore()
      warnSpy.mockRestore()
    })

    it("HE-API-05: 記号を含むタイトルと選択テキストも、そのまま本文に入れる", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(null),
      } as Response)
      const pageTitle = `"A" $& \\ B`
      const selectionText = `it's "$1"`

      execApi(
        {
          ...param,
          pageTitle,
          url: { ...param.url, selectionText },
          fetchOptions: JSON.stringify({
            method: "POST",
            body: '{"title":"${pageTitle}","text":"${text}"}',
          }),
        },
        {} as any,
        vi.fn(),
      )

      const body = fetchSpy.mock.calls[0][1]?.body as string
      expect(JSON.parse(body)).toEqual({
        title: pageTitle,
        text: selectionText,
      })
      fetchSpy.mockRestore()
    })

    it.each([
      ["バックスラッシュを含むURL", { pageUrl: "https://a.com/?q=\\d" }],
      ["制御文字を含むタイトル", { pageTitle: "inter\u0002national" }],
    ])("HE-API-08: 境界値: %sも本文に入れて送信する", async (_, value) => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(null),
      } as Response)

      execApi(
        {
          ...param,
          ...value,
          fetchOptions: JSON.stringify({
            method: "POST",
            body: '{"pageUrl":"${pageUrl}","pageTitle":"${pageTitle}"}',
          }),
        },
        {} as any,
        vi.fn(),
      )

      const body = fetchSpy.mock.calls[0][1]?.body as string
      expect(JSON.parse(body)).toEqual({ pageUrl: "", pageTitle: "", ...value })
      fetchSpy.mockRestore()
    })

    it("HE-API-09: 正常系: JSONでない本文でもスラッシュをそのまま送り、記号を含む変数名も置き換える", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(null),
      } as Response)

      execApi(
        {
          ...param,
          url: { ...param.url, selectionText: "https://a.com/b" },
          fetchOptions: '{"method":"POST","body":"${text} ${$key} ${c++}"}',
          variables: [
            { name: "$key", value: "1" },
            { name: "c++", value: "2" },
          ],
        },
        {} as any,
        vi.fn(),
      )

      expect(fetchSpy.mock.calls[0][1]?.body).toBe("https://a.com/b 1 2")
      fetchSpy.mockRestore()
    })

    it("HE-API-06: 正常系: クリップボードを使う指定なら、その内容をURLと本文に入れる", async () => {
      vi.mocked(readClipboard).mockResolvedValue({ clipboardText: "copied" })
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(null),
      } as Response)
      const response = vi.fn()

      execApi(
        {
          ...param,
          url: {
            ...param.url,
            selectionText: "",
            selectionFromClipboard: true,
          },
          fetchOptions: '{"method":"POST","body":"${text}"}',
        },
        {} as any,
        response,
      )

      await vi.waitFor(() => expect(response).toHaveBeenCalled())
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://api.example.com/?q=copied",
        { method: "POST", body: "copied" },
      )
      fetchSpy.mockRestore()
    })

    it("HE-API-07: 異常系: クリップボードを読めなければリクエストせず失敗を応答する", async () => {
      vi.mocked(readClipboard).mockResolvedValue({
        clipboardText: "",
        err: "denied",
      })
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
      const fetchSpy = vi.spyOn(globalThis, "fetch")
      const response = vi.fn()

      execApi(
        { ...param, url: { ...param.url, selectionFromClipboard: true } },
        {} as any,
        response,
      )

      await vi.waitFor(() =>
        expect(response).toHaveBeenCalledWith({ ok: false, res: "denied" }),
      )
      expect(fetchSpy).not.toHaveBeenCalled()
      fetchSpy.mockRestore()
      warnSpy.mockRestore()
    })

    it("HE-API-02: 成功時はレスポンスのJSONを応答する", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ result: 1 }),
      } as Response)
      const response = vi.fn()

      execApi(param, {} as any, response)

      await vi.waitFor(() =>
        expect(response).toHaveBeenCalledWith({ ok: true, res: { result: 1 } }),
      )
      fetchSpy.mockRestore()
    })

    it("HE-API-03: 成功時はJSONでない本文でも成功を応答する", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError("Unexpected end of JSON")),
      } as unknown as Response)
      const response = vi.fn()

      execApi(param, {} as any, response)

      await vi.waitFor(() =>
        expect(response).toHaveBeenCalledWith({ ok: true, res: null }),
      )
      fetchSpy.mockRestore()
    })

    it("HE-API-04: HTTPエラーのステータスでは失敗を応答する", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ error: "bad request" }),
      } as Response)
      const response = vi.fn()

      execApi(param, {} as any, response)

      await vi.waitFor(() =>
        expect(response).toHaveBeenCalledWith({
          ok: false,
          res: { error: "bad request" },
        }),
      )
      fetchSpy.mockRestore()
    })

    it("HE-API-05: fetchOptionsが不正なJSONならエラーメッセージで失敗を応答する", () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
      const fetchSpy = vi.spyOn(globalThis, "fetch")
      const response = vi.fn()

      execApi({ ...param, fetchOptions: "{" }, {} as any, response)

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith({
        ok: false,
        res: expect.any(String),
      })
      fetchSpy.mockRestore()
      errorSpy.mockRestore()
    })
  })
})
