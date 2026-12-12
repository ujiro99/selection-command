import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { Settings } from "@/services/settings/settings"
import { ServiceWorkerCommand } from "@/services/ipc"
import { openOptionPage } from "@/services/chrome"
import { NEW_HUB_URL, VERSION, SHORTCUT_NO_SELECTION_BEHAVIOR } from "@/const"
// Imported before any vi.doMock, so this is the real event name table.
import { ANALYTICS_EVENTS } from "@/services/analytics"

// Replace chrome.sidePanel to emulate browsers with/without the API.
const setSidePanel = (value: unknown) => {
  ;(chrome as unknown as { sidePanel: unknown }).sidePanel = value
}

// Mock dependencies
vi.mock("@/services/settings/enhancedSettings")
vi.mock("@/services/settings/settings")
vi.mock("@/services/settings/settingsCache")
vi.mock("@/services/aiPromptFaviconSync")
vi.mock("@/services/storage")
vi.mock("@/services/chrome")
vi.mock("@/services/serviceWorkerData")
vi.mock("@/services/contextMenus")
vi.mock("@/action/serviceWorker")
vi.mock("@/action/helper")
vi.mock("@/services/pageAction/serviceWorker")
vi.mock("@/services/installEnvironment", () => ({
  getInstallEnvironmentParams: vi.fn().mockResolvedValue({
    install_type: "normal",
    user_agent_1: "Mozilla/5.0",
    is_webdriver: "true",
  }),
}))
vi.mock("@import-if", () => ({
  importIf: vi.fn(),
}))

const mockEnhancedSettings = vi.mocked(enhancedSettings)
const mockSettings = vi.mocked(Settings)

// Runs first: later tests replace modules (e.g. IPC) with partial mocks.
describe("Browser zoom", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
  })

  it("ZM-01: getZoom responds with the zoom factor of the sender's tab", async () => {
    vi.mocked(chrome.tabs.getZoom).mockResolvedValue(0.8 as never)
    const { testExports } = await import("../service_worker")
    const response = vi.fn()

    const isAsync = testExports.commandFuncs[ServiceWorkerCommand.getZoom](
      undefined,
      { tab: { id: 7 } } as chrome.runtime.MessageSender,
      response,
    )

    expect(isAsync).toBe(true)
    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(0.8))
    expect(chrome.tabs.getZoom).toHaveBeenCalledWith(7)
  })

  it("ZM-02: getZoom responds with 1 when the sender has no tab", async () => {
    const { testExports } = await import("../service_worker")
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.getZoom](
      undefined,
      {} as chrome.runtime.MessageSender,
      response,
    )

    expect(response).toHaveBeenCalledWith(1)
    expect(chrome.tabs.getZoom).not.toHaveBeenCalled()
  })

  it("ZM-03: getZoom responds with 1 when the zoom cannot be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.mocked(chrome.tabs.getZoom).mockRejectedValue(new Error("No tab"))
    const { testExports } = await import("../service_worker")
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.getZoom](
      undefined,
      { tab: { id: 7 } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(1))
    warn.mockRestore()
  })

  it("ZM-04: forwards zoom changes to the tab", async () => {
    const { Ipc, TabCommand } = await import("@/services/ipc")
    const sendTab = vi.spyOn(Ipc, "sendTab").mockResolvedValue(true)
    await import("../service_worker")

    const listener = vi.mocked(chrome.tabs.onZoomChange.addListener).mock
      .calls[0][0]
    listener({ tabId: 7, newZoomFactor: 1.5 } as never)

    expect(sendTab).toHaveBeenCalledWith(7, TabCommand.zoomChanged, {
      zoomFactor: 1.5,
    })
    sendTab.mockRestore()
  })
})

describe("Hover card windows", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
  })

  const loadWithShow = async () => {
    const showHoverWindow = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/hoverCard/hoverWindowService", async (orig) => ({
      ...(await orig<object>()),
      showHoverWindow,
    }))
    const { testExports } = await import("../service_worker")
    vi.doUnmock("@/services/hoverCard/hoverWindowService")
    return { testExports, showHoverWindow }
  }

  it("HC-SW-01: 正常系: 通常のタブからはホバーウィンドウを開く", async () => {
    const { testExports, showHoverWindow } = await loadWithShow()
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.showHoverWindow](
      {} as never,
      { tab: { id: 7, incognito: false } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(true))
    expect(showHoverWindow).toHaveBeenCalled()
  })

  it("HC-SW-02: 異常系: シークレットのタブからは開かない（通常のウィンドウに選択が出るため）", async () => {
    const { testExports, showHoverWindow } = await loadWithShow()
    const response = vi.fn()

    const isAsync = testExports.commandFuncs[
      ServiceWorkerCommand.showHoverWindow
    ](
      {} as never,
      { tab: { id: 7, incognito: true } } as chrome.runtime.MessageSender,
      response,
    )

    expect(isAsync).toBe(false)
    expect(response).toHaveBeenCalledWith(false)
    expect(showHoverWindow).not.toHaveBeenCalled()
  })
})

describe("Wiktionary lookups", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
  })

  const load = async (fetchImpl: () => Promise<unknown>) => {
    const fetchWiktionaryDefinition = vi.fn(fetchImpl)
    vi.doMock("@/services/hoverCard/wiktionaryApi", async (orig) => ({
      ...(await orig<object>()),
      fetchWiktionaryDefinition,
    }))
    const { testExports } = await import("../service_worker")
    vi.doUnmock("@/services/hoverCard/wiktionaryApi")
    return { testExports, fetchWiktionaryDefinition }
  }

  it("HC-SW-03: 異常系: 取得が例外を投げても error を応答する", async () => {
    const { testExports } = await load(() => Promise.reject(new Error("x")))
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.fetchWiktionaryDefinition](
      { word: "apple" },
      { tab: { id: 7, incognito: false } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() =>
      expect(response).toHaveBeenCalledWith(
        expect.objectContaining({ status: "error" }),
      ),
    )
  })

  it("HC-SW-04: 異常系: シークレットのタブからの語は Wikimedia に送らない", async () => {
    const { testExports, fetchWiktionaryDefinition } = await load(() =>
      Promise.resolve({ status: "notFound" }),
    )
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.fetchWiktionaryDefinition](
      { word: "apple" },
      { tab: { id: 7, incognito: true } } as chrome.runtime.MessageSender,
      response,
    )

    expect(response).toHaveBeenCalledWith(
      expect.objectContaining({ status: "error" }),
    )
    expect(fetchWiktionaryDefinition).not.toHaveBeenCalled()
  })

  it("HC-SW-05: 異常系: ホバーウィンドウの処理が失敗したら false を応答する", async () => {
    vi.doMock("@/services/hoverCard/hoverWindowService", async (orig) => ({
      ...(await orig<object>()),
      showHoverWindow: vi.fn().mockRejectedValue(new Error("x")),
    }))
    const { testExports } = await import("../service_worker")
    vi.doUnmock("@/services/hoverCard/hoverWindowService")
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.showHoverWindow](
      {} as never,
      { tab: { id: 7, incognito: false } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(false))
    error.mockRestore()
  })
})

describe("Service Worker Migration", () => {
  // Common test data factory
  const createTestSettings = (overrides = {}) => ({
    commands: [
      {
        id: "test-command-123",
        title: "Test Search Command",
        searchUrl: "https://example.com/search?q=%s",
        iconUrl: "https://example.com/icon.png",
        openMode: "tab" as const,
        parentFolderId: "",
        popupOption: {
          width: 400,
          height: 300,
        },
      },
      {
        id: "other-command",
        title: "Other Command",
        searchUrl: "https://other.com/search?q=%s",
        iconUrl: "",
        openMode: "tab" as const,
        parentFolderId: "",
      },
    ],
    folders: [],
    pageRules: [
      {
        urlPattern: "https://existing.com",
        popupEnabled: "enable" as const,
        popupPlacement: { x: 100, y: 100 },
        linkCommandEnabled: "inherit" as const,
      },
    ],
    stars: [{ id: "existing-star-1" }, { id: "existing-star-2" }],
    shortcuts: {
      shortcuts: [
        {
          id: "test-shortcut-cmd",
          commandId: "test-command-123",
          key: "Ctrl+Shift+T",
          noSelectionBehavior: "DO_NOTHING" as const,
        },
        {
          id: "other-shortcut",
          commandId: "other-command",
          key: "Ctrl+Shift+O",
          noSelectionBehavior: "DO_NOTHING" as const,
        },
      ],
    },
    commandExecutionCount: 0,
    hasShownReviewRequest: false,
    ...overrides,
  })

  beforeEach(() => {
    vi.clearAllMocks()

    // Setup default mocks
    mockEnhancedSettings.get.mockResolvedValue({
      commands: [],
      folders: [],
      pageRules: [],
      stars: [],
      shortcuts: { shortcuts: [] },
      commandExecutionCount: 0,
      hasShownReviewRequest: false,
    } as any)

    mockSettings.get.mockResolvedValue({
      commands: [],
      folders: [],
      pageRules: [],
      stars: [],
      shortcuts: { shortcuts: [] },
      commandExecutionCount: 0,
      hasShownReviewRequest: false,
    } as any)

    mockSettings.set.mockResolvedValue(true)
    mockSettings.updateCommands.mockResolvedValue(true)
  })

  afterEach(() => {
    // Remove chrome.windows.getCurrent overridden in a test so it doesn't
    // leak into other tests (it isn't defined in the global setup).
    delete (chrome.windows as any).getCurrent
  })

  it("MG-01-a: should call enhancedSettings.get() in addPageRule and open option page with addPageRule param when no matching rule exists", async () => {
    const initialSettings = createTestSettings()
    mockEnhancedSettings.get.mockResolvedValue(initialSettings as any)

    const { testExports } = await import("../service_worker")

    const mockSender = {} as chrome.runtime.MessageSender
    const newUrl = "https://example.com"

    testExports.commandFuncs[ServiceWorkerCommand.addPageRule](
      { url: newUrl },
      mockSender,
      vi.fn(),
    )

    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(mockEnhancedSettings.get).toHaveBeenCalled()
    expect(mockSettings.set).not.toHaveBeenCalled()
    expect(openOptionPage).toHaveBeenCalledWith(
      expect.stringContaining(`addPageRule=${encodeURIComponent(newUrl)}`),
    )
  })

  it("MG-01-b: should call enhancedSettings.get() in updateWindowSize function and pass correct values to Settings.updateCommands", async () => {
    // Setup initial settings data that enhancedSettings.get() should return
    const testCommandId = "test-command-123" // Use the same ID as in createTestSettings
    const initialSettings = createTestSettings()

    mockEnhancedSettings.get.mockResolvedValue(initialSettings as any)

    // Import the module and get test exports
    const { testExports } = await import("../service_worker")

    // Call the updateWindowSize function with new dimensions
    const newWidth = 800
    const newHeight = 600
    await testExports.updateWindowSize(testCommandId, newWidth, newHeight)

    // Wait for async operations
    await new Promise((resolve) => setTimeout(resolve, 10))

    // This should fail initially because the function still uses Settings.get() instead of enhancedSettings.get()
    expect(mockEnhancedSettings.get).toHaveBeenCalled()

    // Verify that Settings.updateCommands was called with the updated command
    // The test expects the function to:
    // 1. Call enhancedSettings.get() to get current settings
    // 2. Find the command by ID and update its popupOption
    // 3. Call Settings.updateCommands() with the updated command
    expect(mockSettings.updateCommands).toHaveBeenCalledWith([
      expect.objectContaining({
        id: testCommandId,
        title: "Test Search Command",
        popupOption: {
          width: newWidth,
          height: newHeight,
        },
      }),
    ])
  })

  it("MG-01-c: should call enhancedSettings.get() in toggleStar function and pass correct values to Settings.set", async () => {
    // Test case 1: Adding a star (ID not in stars array)
    const testId = "new-test-star"
    const initialSettings = createTestSettings()

    mockEnhancedSettings.get.mockResolvedValue(initialSettings as any)

    // Import the module and get test exports
    const { testExports } = await import("../service_worker")

    // Call the toggleStar function to add a new star
    const mockResponse = vi.fn()
    const mockSender = {} as chrome.runtime.MessageSender

    testExports.commandFuncs[ServiceWorkerCommand.toggleStar](
      { id: testId },
      mockSender,
      mockResponse,
    )

    // Wait for async operations
    await new Promise((resolve) => setTimeout(resolve, 10))

    // This should fail initially because the function still uses Settings.get() instead of enhancedSettings.get()
    expect(mockEnhancedSettings.get).toHaveBeenCalled()

    // Verify that Settings.set was called with the star added
    expect(mockSettings.set).toHaveBeenCalledWith(
      expect.objectContaining({
        stars: expect.arrayContaining([
          { id: "existing-star-1" },
          { id: "existing-star-2" },
          { id: testId }, // New star should be added
        ]),
      }),
      true,
    )
  })

  it("MG-01-c-remove: should remove existing star in toggleStar function", async () => {
    // Test case 2: Removing a star (ID exists in stars array)
    const existingStarId = "existing-star-2"
    const initialSettings = createTestSettings({
      stars: [
        { id: "existing-star-1" },
        { id: existingStarId },
        { id: "existing-star-3" },
      ],
    })

    mockEnhancedSettings.get.mockResolvedValue(initialSettings as any)

    // Import the module and get test exports
    const { testExports } = await import("../service_worker")

    // Call the toggleStar function to remove an existing star
    const mockResponse = vi.fn()
    const mockSender = {} as chrome.runtime.MessageSender

    testExports.commandFuncs[ServiceWorkerCommand.toggleStar](
      { id: existingStarId },
      mockSender,
      mockResponse,
    )

    // Wait for async operations
    await new Promise((resolve) => setTimeout(resolve, 10))

    // This should fail initially because the function still uses Settings.get() instead of enhancedSettings.get()
    expect(mockEnhancedSettings.get).toHaveBeenCalled()

    // Verify that Settings.set was called with the star removed
    expect(mockSettings.set).toHaveBeenCalledWith(
      expect.objectContaining({
        stars: expect.arrayContaining([
          { id: "existing-star-1" },
          { id: "existing-star-3" },
        ]),
      }),
      true,
    )

    // Verify that the removed star is not in the array
    const setCall =
      mockSettings.set.mock.calls[mockSettings.set.mock.calls.length - 1]
    const settingsArg = setCall[0]
    expect(settingsArg.stars).not.toContain(
      expect.objectContaining({ id: existingStarId }),
    )
  })

  const setupOnCommand = async ({
    tab,
    tabSelection,
    noSelectionBehavior = SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
    chromeFocused = true,
    executeActionResult = new Error("Tab execution failed"),
  }: {
    tab: { id: number; url: string; windowId: number }
    tabSelection?: unknown
    noSelectionBehavior?: SHORTCUT_NO_SELECTION_BEHAVIOR
    chromeFocused?: boolean
    executeActionResult?: unknown
  }) => {
    const initialSettings = createTestSettings() as any
    initialSettings.shortcuts.shortcuts[0].noSelectionBehavior =
      noSelectionBehavior
    mockEnhancedSettings.get.mockResolvedValue(initialSettings)

    vi.doMock("@/services/chrome", () => ({
      getCurrentTab: vi.fn().mockResolvedValue(tab),
      closeWindow: vi.fn(),
      windowExists: vi.fn(),
    }))

    ;(chrome.windows as any).getLastFocused = vi
      .fn()
      .mockResolvedValue({ id: tab.windowId, focused: chromeFocused })

    // Mock the current window used to center the popup
    ;(chrome.windows as any).getCurrent = vi
      .fn()
      .mockResolvedValue({ left: 1920, top: 0, width: 1600, height: 1000 })

    vi.doMock("@/services/storage", () => ({
      Storage: {
        addListener: vi.fn(),
        get: vi.fn(),
      },
      STORAGE_KEY: { USER: 0 },
      SESSION_STORAGE_KEY: {},
      LOCAL_STORAGE_KEY: {
        CLIENT_ID: "clientId",
      },
    }))

    // Mock the execute function from action/serviceWorker
    const mockExecute = vi.fn().mockResolvedValue(true)
    vi.doMock("@/action/serviceWorker", () => ({
      execute: mockExecute,
    }))

    // By default executeAction fails, to force service worker execution.
    const mockIpcSendTab = vi.fn(async (_tabId: number, command: string) =>
      command === "getSelection" ? tabSelection : executeActionResult,
    )
    vi.doMock("@/services/ipc", () => ({
      Ipc: {
        sendTab: mockIpcSendTab,
        addListener: vi.fn(),
      },
      ServiceWorkerCommand: {
        addPageRule: "addPageRule",
        toggleStar: "toggleStar",
      },
      TabCommand: {
        executeAction: "executeAction",
        getSelection: "getSelection",
      },
    }))

    // Clear the module cache to ensure fresh import
    vi.resetModules()

    // Import the module to trigger the listener setup
    await import("../service_worker")

    // Get the registered listener function
    const listenerCalls = (chrome.commands.onCommand.addListener as any).mock
      .calls
    expect(listenerCalls.length).toBeGreaterThan(0)

    const commandListener = listenerCalls[listenerCalls.length - 1][0]
    return { commandListener, mockExecute, mockIpcSendTab }
  }

  const runShortcut = async (commandListener: (name: string) => unknown) => {
    await commandListener("test-shortcut-cmd")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }

  it("MG-01-d: should call enhancedSettings.get() in onCommand function and pass correct command to action/serviceWorker.execute", async () => {
    const testShortcutId = "test-shortcut-cmd"
    const testCommandId = "test-command-123"

    const { commandListener, mockExecute } = await setupOnCommand({
      tab: { id: 1, url: "https://example.com", windowId: 1 },
      tabSelection: "test selection text",
    })

    // Call the listener with our test shortcut command
    await commandListener(testShortcutId)

    // Wait for async operations
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(mockEnhancedSettings.get).toHaveBeenCalled()

    // Verify that the execute function was called with the correct command
    // The test expects the function to:
    // 1. Call enhancedSettings.get() to get current settings
    // 2. Find the shortcut by commandName (testShortcutId)
    // 3. Find the command by shortcut.commandId (testCommandId)
    // 4. Call execute() from action/serviceWorker with the found command
    expect(mockExecute).toHaveBeenCalledWith(
      expect.objectContaining({
        command: expect.objectContaining({
          id: testCommandId,
          title: "Test Search Command",
          searchUrl: "https://example.com/search?q=%s",
          openMode: "tab",
        }),
        // Popup (400x300) centered in the current window (1600x1000)
        position: { x: 600, y: 350 },
        selectionText: "test selection text",
        target: null,
        selectionFromClipboard: false,
        pageUrl: "https://example.com",
      }),
    )
  })

  it("MG-01-e: should not ask a chrome:// tab for its selection and fall back to the clipboard", async () => {
    const { commandListener, mockExecute, mockIpcSendTab } =
      await setupOnCommand({
        tab: { id: 2, url: "chrome://settings/", windowId: 1 },
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
      })

    await runShortcut(commandListener)

    expect(mockIpcSendTab).not.toHaveBeenCalled()
    expect(mockExecute).toHaveBeenCalledWith(
      expect.objectContaining({
        selectionText: "",
        selectionFromClipboard: true,
        pageUrl: "chrome://settings/",
      }),
    )
  })

  it("MG-01-f: should do nothing when the tab has no selection and noSelectionBehavior is DO_NOTHING", async () => {
    const { commandListener, mockExecute, mockIpcSendTab } =
      await setupOnCommand({
        tab: { id: 1, url: "https://example.com", windowId: 1 },
        tabSelection: "",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
      })

    await runShortcut(commandListener)

    expect(mockIpcSendTab).not.toHaveBeenCalledWith(
      1,
      "executeAction",
      expect.anything(),
    )
    expect(mockExecute).not.toHaveBeenCalled()
  })

  it("MG-01-g: should pass the selection of the tab to the content script", async () => {
    const { commandListener, mockExecute, mockIpcSendTab } =
      await setupOnCommand({
        tab: { id: 1, url: "https://example.com", windowId: 1 },
        tabSelection: "selected",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
        executeActionResult: true,
      })

    await runShortcut(commandListener)

    expect(mockIpcSendTab).toHaveBeenCalledWith(1, "getSelection")
    expect(mockIpcSendTab).toHaveBeenCalledWith(1, "executeAction", {
      command: expect.objectContaining({ id: "test-command-123" }),
      selectionText: "selected",
      selectionFromClipboard: false,
    })
    expect(mockExecute).not.toHaveBeenCalled()
  })

  it("MG-01-h: should treat the selection as empty when the tab doesn't respond", async () => {
    // e.g. the content script isn't injected yet.
    const { commandListener, mockExecute } = await setupOnCommand({
      tab: { id: 1, url: "https://example.com", windowId: 1 },
      tabSelection: undefined,
      noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
    })

    await runShortcut(commandListener)

    expect(mockExecute).toHaveBeenCalledWith(
      expect.objectContaining({
        selectionText: "",
        selectionFromClipboard: true,
      }),
    )
  })

  it("MG-01-i: should treat the selection as empty when another app has focus", async () => {
    // e.g. a global shortcut pressed right after copying text in another app.
    const { commandListener, mockIpcSendTab } = await setupOnCommand({
      tab: { id: 1, url: "https://example.com", windowId: 1 },
      tabSelection: "selected",
      noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
      chromeFocused: false,
      executeActionResult: true,
    })

    await runShortcut(commandListener)

    expect(mockIpcSendTab).not.toHaveBeenCalledWith(1, "getSelection")
    expect(mockIpcSendTab).toHaveBeenCalledWith(1, "executeAction", {
      command: expect.objectContaining({ id: "test-command-123" }),
      selectionText: "",
      selectionFromClipboard: true,
    })
  })
})

describe("Popup Auto-Close Delay", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("PAC-01: should close popups immediately when delay is not set", async () => {
    // Mock WindowStackManager
    const mockGetWindowsToClose = vi
      .fn()
      .mockResolvedValue([{ id: 100, commandId: "test", srcWindowId: 1 }])
    const mockRemoveWindow = vi.fn().mockResolvedValue(undefined)

    vi.doMock("@/services/windowStackManager", () => ({
      WindowStackManager: {
        getWindowsToClose: mockGetWindowsToClose,
        removeWindow: mockRemoveWindow,
        getKeepOpenIds: vi.fn().mockResolvedValue(new Set()),
      },
    }))

    // Mock closeWindow
    const mockCloseWindow = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/chrome", () => ({
      closeWindow: mockCloseWindow,
      windowExists: vi.fn(),
      getCurrentTab: vi.fn().mockResolvedValue({ id: 1 }),
    }))

    // Mock enhancedSettings to return no delay
    mockEnhancedSettings.getSection.mockResolvedValue({
      windowOption: {
        popupAutoCloseDelay: undefined,
      },
    } as any)

    // Mock Storage
    const mockStorageSet = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/storage", () => ({
      Storage: {
        addListener: vi.fn(),
        set: mockStorageSet,
      },
      STORAGE_KEY: { USER: 0 },
      SESSION_STORAGE_KEY: {},
    }))

    // Clear module cache and re-import
    vi.resetModules()
    await import("../service_worker")

    // Get the registered listener
    const listenerCalls = (chrome.windows.onFocusChanged.addListener as any)
      .mock.calls
    expect(listenerCalls.length).toBeGreaterThan(0)
    const focusChangedListener = listenerCalls[listenerCalls.length - 1][0]

    // Trigger focus change
    await focusChangedListener(200)

    // Wait for async operations
    await vi.runAllTimersAsync()

    // Verify window was closed immediately (no setTimeout)
    expect(mockCloseWindow).toHaveBeenCalledWith(100, "onFocusChanged")
    expect(mockRemoveWindow).toHaveBeenCalledWith(100)
  })

  it("PAC-02: should delay popup close when delay is set", async () => {
    const delay = 1000 // 1 second

    // Mock WindowStackManager
    const mockGetWindowsToClose = vi
      .fn()
      .mockResolvedValue([{ id: 100, commandId: "test", srcWindowId: 1 }])
    const mockRemoveWindow = vi.fn().mockResolvedValue(undefined)

    vi.doMock("@/services/windowStackManager", () => ({
      WindowStackManager: {
        getWindowsToClose: mockGetWindowsToClose,
        removeWindow: mockRemoveWindow,
        getKeepOpenIds: vi.fn().mockResolvedValue(new Set()),
      },
    }))

    // Mock closeWindow
    const mockCloseWindow = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/chrome", () => ({
      closeWindow: mockCloseWindow,
      windowExists: vi.fn(),
      getCurrentTab: vi.fn().mockResolvedValue({ id: 1 }),
    }))

    // Mock enhancedSettings to return delay
    mockEnhancedSettings.getSection.mockResolvedValue({
      windowOption: {
        popupAutoCloseDelay: delay,
      },
    } as any)

    // Mock Storage
    const mockStorageSet = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/storage", () => ({
      Storage: {
        addListener: vi.fn(),
        set: mockStorageSet,
      },
      STORAGE_KEY: { USER: 0 },
      SESSION_STORAGE_KEY: {},
    }))

    // Clear module cache and re-import
    vi.resetModules()
    await import("../service_worker")

    // Get the registered listener
    const listenerCalls = (chrome.windows.onFocusChanged.addListener as any)
      .mock.calls
    const focusChangedListener = listenerCalls[listenerCalls.length - 1][0]

    // Trigger focus change
    await focusChangedListener(200)

    // Window should not be closed immediately
    expect(mockCloseWindow).not.toHaveBeenCalled()

    // Advance timers by the delay amount
    await vi.advanceTimersByTimeAsync(delay)

    // Now window should be closed
    expect(mockCloseWindow).toHaveBeenCalledWith(100, "onFocusChanged")
    expect(mockRemoveWindow).toHaveBeenCalledWith(100)
  })

  it("PAC-03: should cancel timeout when focus returns before delay", async () => {
    const delay = 1000 // 1 second

    // Mock WindowStackManager - first returns windows to close, then empty array
    const mockGetWindowsToClose = vi
      .fn()
      .mockResolvedValueOnce([{ id: 100, commandId: "test", srcWindowId: 1 }])
      .mockResolvedValueOnce([]) // No windows to close when focus returns
    const mockRemoveWindow = vi.fn().mockResolvedValue(undefined)

    vi.doMock("@/services/windowStackManager", () => ({
      WindowStackManager: {
        getWindowsToClose: mockGetWindowsToClose,
        removeWindow: mockRemoveWindow,
        getKeepOpenIds: vi.fn().mockResolvedValue(new Set()),
      },
    }))

    // Mock closeWindow
    const mockCloseWindow = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/chrome", () => ({
      closeWindow: mockCloseWindow,
      windowExists: vi.fn(),
      getCurrentTab: vi.fn().mockResolvedValue({ id: 1 }),
    }))

    // Mock enhancedSettings to return delay
    mockEnhancedSettings.getSection.mockResolvedValue({
      windowOption: {
        popupAutoCloseDelay: delay,
      },
    } as any)

    // Mock Storage
    const mockStorageSet = vi.fn().mockResolvedValue(undefined)
    vi.doMock("@/services/storage", () => ({
      Storage: {
        addListener: vi.fn(),
        set: mockStorageSet,
      },
      STORAGE_KEY: { USER: 0 },
      SESSION_STORAGE_KEY: {},
    }))

    // Clear module cache and re-import
    vi.resetModules()
    await import("../service_worker")

    // Get the registered listener
    const listenerCalls = (chrome.windows.onFocusChanged.addListener as any)
      .mock.calls
    const focusChangedListener = listenerCalls[listenerCalls.length - 1][0]

    // Trigger focus change (popup loses focus)
    await focusChangedListener(200)

    // Window should not be closed yet
    expect(mockCloseWindow).not.toHaveBeenCalled()

    // Advance timers only halfway
    await vi.advanceTimersByTimeAsync(delay / 2)

    // Focus returns to popup (no windows to close)
    await focusChangedListener(100)

    // Advance remaining time
    await vi.advanceTimersByTimeAsync(delay / 2 + 100)

    // Window should NOT be closed because timeout was cancelled
    expect(mockCloseWindow).not.toHaveBeenCalled()
    expect(mockRemoveWindow).not.toHaveBeenCalled()
  })
})

const mockGetBrowserEnvironmentParams = () => ({
  browser_brands: "Chromium/141",
  is_webdriver: "false",
})

describe("onInstalled: installed analytics event", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    // clearAllMocks keeps implementations, which would leak between tests.
    vi.mocked(chrome.tabs.create).mockReset()
  })

  it("IN-01: sends the installed event when reason is install", async () => {
    const mockSendEvent = vi.fn()
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: mockSendEvent,
      getOrCreateClientId: vi.fn().mockResolvedValue("test-client-id"),
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    expect(listenerCalls.length).toBeGreaterThan(0)
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.INSTALL,
    })

    expect(mockSendEvent).toHaveBeenCalledWith(
      "installed",
      {
        browser_brands: "Chromium/141",
        // The offscreen probe result overrides the worker's own value.
        is_webdriver: "true",
        install_type: "normal",
        user_agent_1: "Mozilla/5.0",
        // chrome.windows.getAll is not mocked, so the count is unknown.
        window_count: -1,
        client_id_ready: "true",
      },
      "ServiceWorker",
    )
  })

  it("IN-02: does not send the installed event when reason is update", async () => {
    const mockSendEvent = vi.fn()
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: mockSendEvent,
      getOrCreateClientId: vi.fn().mockResolvedValue("test-client-id"),
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.UPDATE,
    })

    expect(mockSendEvent).not.toHaveBeenCalledWith(
      "installed",
      expect.anything(),
      expect.anything(),
    )
  })

  it("IN-03: opens the onboarding page tab when reason is install", async () => {
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: vi.fn(),
      getOrCreateClientId: vi.fn().mockResolvedValue("test-client-id"),
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.INSTALL,
    })

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: "src/onboarding_page.html",
    })
  })

  it("IN-04: does not open the onboarding page tab when reason is update", async () => {
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: vi.fn(),
      getOrCreateClientId: vi.fn().mockResolvedValue("test-client-id"),
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.UPDATE,
    })

    expect(chrome.tabs.create).not.toHaveBeenCalledWith(
      expect.objectContaining({ url: "src/onboarding_page.html" }),
    )
  })
})

describe("onInstalled: onboarding diagnostics (#479)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    // clearAllMocks keeps implementations, which would leak between tests.
    vi.mocked(chrome.tabs.create).mockReset()
  })

  // Load service_worker with the given analytics mocks and run its
  // onInstalled listener for a fresh install.
  const runInstall = async (
    mocks: {
      sendEvent?: ReturnType<typeof vi.fn>
      getOrCreateClientId?: ReturnType<typeof vi.fn>
    },
    beforeImport?: () => Promise<void>,
    reason: chrome.runtime.OnInstalledReason = chrome.runtime.OnInstalledReason
      .INSTALL,
  ) => {
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) =>
        error instanceof Error ? error.message : String(error),
      sendEvent: mocks.sendEvent ?? vi.fn(),
      getOrCreateClientId:
        mocks.getOrCreateClientId ??
        vi.fn().mockResolvedValue("test-client-id"),
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))
    vi.resetModules()
    await beforeImport?.()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    const onInstalledListener = listenerCalls[listenerCalls.length - 1][0]
    await onInstalledListener({ reason })
  }

  it("IN-05: settles the client_id before sending events or opening the onboarding tab", async () => {
    const order: string[] = []
    const getOrCreateClientId = vi.fn(async () => {
      order.push("client_id")
      return "test-client-id"
    })
    const sendEvent = vi.fn((name: string) => {
      order.push(name)
    })
    vi.mocked(chrome.tabs.create).mockImplementation((async () => {
      order.push("tabs.create")
    }) as any)

    await runInstall({ sendEvent, getOrCreateClientId })

    expect(order.indexOf("client_id")).toBe(0)
    expect(order.indexOf("installed")).toBeGreaterThan(0)
    expect(order.indexOf("tabs.create")).toBeGreaterThan(0)
  })

  it("IN-06: reports a successful onboarding tab creation", async () => {
    const sendEvent = vi.fn()
    vi.mocked(chrome.tabs.create).mockResolvedValue({} as any)

    await runInstall({ sendEvent })

    expect(sendEvent).toHaveBeenCalledWith(
      "onboarding_tab_opened",
      { success: "true" },
      "ServiceWorker",
    )
  })

  it("IN-07: reports a failed onboarding tab creation without failing the initialization", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {})
    const sendEvent = vi.fn()
    vi.mocked(chrome.tabs.create).mockRejectedValue(new Error("No window"))

    await runInstall({ sendEvent })

    expect(sendEvent).toHaveBeenCalledWith(
      "onboarding_tab_opened",
      { success: "false", error_message: "No window" },
      "ServiceWorker",
    )
    expect(sendEvent).not.toHaveBeenCalledWith(
      "install_init_error",
      expect.anything(),
      expect.anything(),
    )

    consoleErrorSpy.mockRestore()
  })

  it("IN-08: reports the failed stage when the install initialization throws", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {})
    const sendEvent = vi.fn()

    await runInstall({ sendEvent }, async () => {
      const { Settings: FreshSettings } =
        await import("@/services/settings/settings")
      vi.mocked(FreshSettings.reset).mockRejectedValueOnce(
        new Error("Sync quota exceeded"),
      )
    })

    expect(sendEvent).toHaveBeenCalledWith(
      "install_init_error",
      { stage: "settings_reset", error_message: "Sync quota exceeded" },
      "ServiceWorker",
    )
    expect(chrome.tabs.create).not.toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })

  it("IN-09: flags the installed event when the client_id could not be settled", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {})
    const sendEvent = vi.fn()
    const getOrCreateClientId = vi
      .fn()
      .mockRejectedValueOnce(new Error("storage error"))
      .mockResolvedValue("test-client-id")

    await runInstall({ sendEvent, getOrCreateClientId })

    expect(sendEvent).toHaveBeenCalledWith(
      "installed",
      expect.objectContaining({ client_id_ready: "false" }),
      "ServiceWorker",
    )
    // The failure is handled in place and the onboarding tab still opens.
    expect(chrome.tabs.create).toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })

  it("IN-10: saves the settings of the existing install on update", async () => {
    await runInstall({}, undefined, chrome.runtime.OnInstalledReason.UPDATE)

    const { Settings: FreshSettings } =
      await import("@/services/settings/settings")
    expect(FreshSettings.saveForExistingInstall).toHaveBeenCalled()
    expect(FreshSettings.reset).not.toHaveBeenCalled()
  })

  it("IN-11: does not treat a new install as an existing install", async () => {
    await runInstall({})

    const { Settings: FreshSettings } =
      await import("@/services/settings/settings")
    expect(FreshSettings.saveForExistingInstall).not.toHaveBeenCalled()
    expect(FreshSettings.reset).toHaveBeenCalled()
  })

  it("IN-13: syncs the AI prompt favicons on update", async () => {
    await runInstall({}, undefined, chrome.runtime.OnInstalledReason.UPDATE)

    const { syncAiPromptFavicons } =
      await import("@/services/aiPromptFaviconSync")
    expect(syncAiPromptFavicons).toHaveBeenCalled()
  })

  it("IN-14: does not sync the AI prompt favicons on a new install", async () => {
    await runInstall({})

    const { syncAiPromptFavicons } =
      await import("@/services/aiPromptFaviconSync")
    expect(syncAiPromptFavicons).not.toHaveBeenCalled()
  })

  it("IN-12: continues the update initialization when saving the settings fails", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {})

    await runInstall(
      {},
      async () => {
        const { Settings: FreshSettings } =
          await import("@/services/settings/settings")
        vi.mocked(FreshSettings.saveForExistingInstall).mockRejectedValueOnce(
          new Error("Sync quota exceeded"),
        )
      },
      chrome.runtime.OnInstalledReason.UPDATE,
    )

    expect(chrome.runtime.setUninstallURL).toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })
})

describe("Uninstall URL (onInstalled)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    // Restore the default UI language even when a test fails midway, so a
    // locale override never leaks into later tests.
    vi.mocked(chrome.i18n.getUILanguage).mockReturnValue("en")
  })

  it("UN-01: should set uninstall URL with client_id and version on install", async () => {
    const mockGetOrCreateClientId = vi.fn().mockResolvedValue("test-client-id")
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: vi.fn(),
      getOrCreateClientId: mockGetOrCreateClientId,
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    expect(listenerCalls.length).toBeGreaterThan(0)
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.INSTALL,
    })
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(mockGetOrCreateClientId).toHaveBeenCalled()
    expect(chrome.runtime.setUninstallURL).toHaveBeenCalledWith(
      `${NEW_HUB_URL}/en/uninstall?client_id=test-client-id&v=${VERSION}`,
    )
  })

  it("UN-02: should fall back to the uninstall URL without client_id when getOrCreateClientId fails, without skipping the rest of initialization", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {})
    const mockGetOrCreateClientId = vi
      .fn()
      .mockRejectedValue(new Error("Quota exceeded"))
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: vi.fn(),
      getOrCreateClientId: mockGetOrCreateClientId,
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.INSTALL,
    })
    await new Promise((resolve) => setTimeout(resolve, 10))

    // Falls back to the URL without client_id instead of leaving the
    // uninstall URL unset.
    expect(chrome.runtime.setUninstallURL).toHaveBeenCalledWith(
      `${NEW_HUB_URL}/en/uninstall`,
    )
    // The client_id failure must not propagate to the outer catch, which
    // would otherwise skip the daily/weekly backup checks that follow.
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(
      "Error during onInstalled initialization:",
      expect.anything(),
    )

    consoleErrorSpy.mockRestore()
  })

  it("UN-03: should include the Hub locale resolved from the UI language on update", async () => {
    vi.mocked(chrome.i18n.getUILanguage).mockReturnValue("ja")
    const mockGetOrCreateClientId = vi.fn().mockResolvedValue("test-client-id")
    vi.doMock("@/services/analytics", () => ({
      ANALYTICS_EVENTS,
      getBrowserEnvironmentParams: mockGetBrowserEnvironmentParams,
      toErrorMessageParam: (error: unknown) => String(error),
      sendEvent: vi.fn(),
      getOrCreateClientId: mockGetOrCreateClientId,
      isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
      isAnalyticsAllowedIn: () => true,
    }))

    vi.resetModules()
    await import("../service_worker")

    const listenerCalls = (chrome.runtime.onInstalled.addListener as any).mock
      .calls
    const onInstalledListener = listenerCalls[0][0]

    await onInstalledListener({
      reason: chrome.runtime.OnInstalledReason.UPDATE,
      previousVersion: "0.0.1",
    })
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(chrome.runtime.setUninstallURL).toHaveBeenCalledWith(
      `${NEW_HUB_URL}/ja/uninstall?client_id=test-client-id&v=${VERSION}`,
    )
  })
})

describe("Window listeners: ServiceWorkerData readiness", () => {
  // Load service_worker with a controllable ServiceWorkerData mock and
  // return the last registered listener for the given window event.
  const setup = async (
    event: "onRemoved" | "onBoundsChanged",
    initialData: Record<string, unknown>,
  ) => {
    let resolveReady!: () => void
    const ready = vi.fn().mockReturnValue(
      new Promise<void>((resolve) => {
        resolveReady = resolve
      }),
    )
    let data = initialData
    const get = vi.fn(() => data)
    const update = vi.fn().mockResolvedValue(true)
    vi.doMock("@/services/serviceWorkerData", () => ({
      ServiceWorkerData: { init: vi.fn(), ready, get, update, set: vi.fn() },
    }))
    vi.doMock("@/services/windowStackManager", () => ({
      WindowStackManager: {
        getStack: vi.fn().mockResolvedValue([]),
        removeWindow: vi.fn().mockResolvedValue(undefined),
      },
    }))

    vi.resetModules()
    await import("../service_worker")

    const calls = vi.mocked(chrome.windows[event].addListener).mock.calls
    const listener = calls[calls.length - 1][0] as (
      arg: unknown,
    ) => Promise<void>
    return {
      listener,
      get,
      update,
      resolveReady: (loaded: Record<string, unknown>) => {
        data = loaded
        resolveReady()
      },
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.doUnmock("@/services/serviceWorkerData")
    vi.doUnmock("@/services/windowStackManager")
  })

  it("SWR-01: onRemoved should remove the window using the loaded state", async () => {
    const { listener, get, update, resolveReady } = await setup("onRemoved", {
      normalWindows: [], // Empty default before the state is loaded
    })

    const done = listener(10)
    await Promise.resolve()
    expect(get).not.toHaveBeenCalled()

    const loaded = {
      normalWindows: [
        { id: 10, commandId: "a", srcWindowId: 1 },
        { id: 20, commandId: "b", srcWindowId: 1 },
      ],
    }
    resolveReady(loaded)
    await done

    expect(update).toHaveBeenCalledWith(expect.any(Function))
    const updater = update.mock.calls[0][0]
    expect(updater(loaded)).toEqual({
      normalWindows: [{ id: 20, commandId: "b", srcWindowId: 1 }],
    })
  })

  it("SWR-02: onRemoved should not write when the window is not a normal window", async () => {
    const { listener, update, resolveReady } = await setup("onRemoved", {
      normalWindows: [],
    })

    const done = listener(99)
    resolveReady({
      normalWindows: [{ id: 10, commandId: "a", srcWindowId: 1 }],
    })
    await done

    expect(update).not.toHaveBeenCalled()
  })

  it("SWR-03: onBoundsChanged should read normalWindows only after the state is loaded", async () => {
    const { listener, get, resolveReady } = await setup("onBoundsChanged", {
      normalWindows: [],
    })

    const done = listener({ id: 10, width: 800, height: 600 })
    await Promise.resolve()
    expect(get).not.toHaveBeenCalled()

    resolveReady({ normalWindows: [] })
    await done

    expect(get).toHaveBeenCalled()
  })
})

describe("Side panel optional capability", () => {
  const originalSidePanel = chrome.sidePanel

  beforeEach(() => {
    vi.clearAllMocks()
    // Re-mock explicitly since preceding suites may doUnmock this module.
    vi.doMock("@/services/serviceWorkerData", () => ({
      ServiceWorkerData: {
        init: vi.fn(),
        ready: vi.fn().mockResolvedValue(undefined),
        get: vi.fn(() => ({ normalWindows: [], sidePanelTabs: [] })),
        update: vi.fn().mockResolvedValue(true),
        set: vi.fn(),
      },
    }))
  })

  afterEach(() => {
    setSidePanel(originalSidePanel)
    vi.doUnmock("@/services/serviceWorkerData")
  })

  it("SP-01: registers onOpened/onClosed listeners when side panel API is available", async () => {
    vi.resetModules()
    await import("../service_worker")

    expect(chrome.sidePanel.onOpened.addListener).toHaveBeenCalledTimes(1)
    expect(chrome.sidePanel.onClosed.addListener).toHaveBeenCalledTimes(1)
  })

  it("SP-02: initializes without error when chrome.sidePanel is not available", async () => {
    setSidePanel(undefined)

    vi.resetModules()
    const mod = await import("../service_worker")

    expect(mod.testExports.commandFuncs).toBeDefined()
    // Other listeners must still be registered.
    expect(chrome.runtime.onInstalled.addListener).toHaveBeenCalled()
  })

  it("SP-03: initializes without error when only side panel events are missing", async () => {
    setSidePanel({
      open: vi.fn(),
      setOptions: vi.fn(),
    })

    vi.resetModules()
    const mod = await import("../service_worker")

    expect(mod.testExports.commandFuncs).toBeDefined()
  })
})

describe("Keep Open", () => {
  const scheduleClose = vi.fn().mockResolvedValue(undefined)
  const setKeepOpen = vi.fn().mockResolvedValue(undefined)
  const isKeepOpen = vi.fn()
  const removeWindow = vi.fn().mockResolvedValue(undefined)
  const getStack = vi.fn()
  const findWindow = vi.fn()
  const windowExists = vi.fn()
  const closeWindow = vi.fn().mockResolvedValue(undefined)
  const getCurrentTab = vi.fn().mockResolvedValue({ id: 1 })

  const win = (id: number, srcWindowId: number, keepOpen?: boolean) => ({
    id,
    commandId: "cmd",
    srcWindowId,
    keepOpen,
  })

  const loadServiceWorker = async () => {
    // Earlier tests leave partial mocks of these modules behind.
    vi.doUnmock("@/services/ipc")
    vi.doUnmock("@/services/storage")
    vi.doMock("@/services/windowStackManager", () => ({
      WindowStackManager: {
        getStack,
        setKeepOpen,
        isKeepOpen,
        removeWindow,
        findWindow,
      },
    }))
    vi.doMock("@/services/chrome", () => ({
      windowExists,
      closeWindow,
      getCurrentTab,
    }))
    vi.doMock("@/services/popupAutoClose", () => ({
      PopupAutoClose: { scheduleClose },
    }))
    vi.doMock("@/services/serviceWorkerData", () => ({
      ServiceWorkerData: {
        init: vi.fn(),
        ready: vi.fn().mockResolvedValue(undefined),
        get: vi.fn(() => ({ normalWindows: [] })),
        update: vi.fn().mockResolvedValue(true),
        set: vi.fn(),
      },
    }))
    vi.resetModules()
    return await import("../service_worker")
  }

  const sendOnHidden = async (windowId: number) => {
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()
    testExports.commandFuncs[ServiceWorkerCommand.onHidden](
      undefined,
      { tab: { id: 1, windowId } } as chrome.runtime.MessageSender,
      response,
    )
    await vi.waitFor(() => expect(response).toHaveBeenCalled())
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.doUnmock("@/services/windowStackManager")
    vi.doUnmock("@/services/popupAutoClose")
    vi.doUnmock("@/services/serviceWorkerData")
    vi.doUnmock("@/services/chrome")
    // Remove APIs added by the open in tab tests.
    delete (chrome.windows as any).getAll
    delete (chrome.windows as any).create
  })

  it("KO-01: onHidden should not touch pending closes for a keep open window", async () => {
    getStack.mockResolvedValue([[win(100, 1, true), win(101, 1)]])

    await sendOnHidden(100)

    expect(scheduleClose).not.toHaveBeenCalled()
  })

  it("KO-02: onHidden should close a window whose only sibling is keep open", async () => {
    const target = win(101, 1)
    getStack.mockResolvedValue([[win(100, 1, true), target]])

    await sendOnHidden(101)

    expect(scheduleClose).toHaveBeenCalledWith([target], "onHidden")
  })

  it("KO-03: onHidden should still skip multiple closable windows", async () => {
    getStack.mockResolvedValue([[win(100, 1), win(101, 1)]])

    await sendOnHidden(100)

    expect(scheduleClose).not.toHaveBeenCalled()
  })

  it("KO-04: setPopupKeepOpen should update the sender's window and respond with the state", async () => {
    isKeepOpen.mockResolvedValue(true)
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()

    const isAsync = testExports.commandFuncs[
      ServiceWorkerCommand.setPopupKeepOpen
    ](
      { keepOpen: true },
      { tab: { windowId: 100 } } as chrome.runtime.MessageSender,
      response,
    )

    expect(isAsync).toBe(true)
    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(true))
    expect(setKeepOpen).toHaveBeenCalledWith(100, true)
  })

  it("KO-05: getPopupKeepOpen should respond with false when the sender has no tab", async () => {
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.getPopupKeepOpen](
      undefined,
      {} as chrome.runtime.MessageSender,
      response,
    )

    expect(response).toHaveBeenCalledWith(false)
    expect(isKeepOpen).not.toHaveBeenCalled()
  })

  it("KO-07: setPopupKeepOpen should respond with the previous state when the update fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    setKeepOpen.mockRejectedValueOnce(new Error("Quota exceeded"))
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.setPopupKeepOpen](
      { keepOpen: true },
      { tab: { windowId: 100 } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(false))
    error.mockRestore()
  })

  it("KO-08: getPopupKeepOpen should respond with false when the state cannot be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    isKeepOpen.mockRejectedValueOnce(new Error("Read failed"))
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()

    testExports.commandFuncs[ServiceWorkerCommand.getPopupKeepOpen](
      undefined,
      { tab: { windowId: 100 } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(false))
    error.mockRestore()
  })

  it("KO-06: onRemoved should remove the closed window from the stack", async () => {
    await loadServiceWorker()
    const calls = vi.mocked(chrome.windows.onRemoved.addListener).mock.calls
    const listener = calls[calls.length - 1][0] as unknown as (
      id: number,
    ) => Promise<void>

    await listener(100)

    // Keep open or not, a closed window must not stay in the stack.
    expect(removeWindow).toHaveBeenCalledWith(100)
  })

  describe("openInTab", () => {
    const popupSender = {
      tab: { windowId: 100, url: "https://example.com/", incognito: false },
    } as chrome.runtime.MessageSender

    const sendOpenInTab = async () => {
      const { testExports } = await loadServiceWorker()
      const response = vi.fn()
      testExports.commandFuncs[ServiceWorkerCommand.openInTab](
        undefined,
        popupSender,
        response,
      )
      await vi.waitFor(() => expect(response).toHaveBeenCalled())
      return response
    }

    const normalWindow = (id: number, focused = false, incognito = false) =>
      ({ id, focused, incognito, type: "normal" }) as chrome.windows.Window

    beforeEach(() => {
      vi.mocked(chrome.tabs.create).mockResolvedValue({} as any)
      ;(chrome.windows as any).getAll = vi.fn().mockResolvedValue([])
      ;(chrome.windows as any).getLastFocused = vi
        .fn()
        .mockRejectedValue(new Error("no window"))
      ;(chrome.windows as any).create = vi.fn().mockResolvedValue({})
    })

    it("KO-09: should open the tab in the source window when it is a normal window", async () => {
      findWindow.mockResolvedValue(win(100, 1, true))
      windowExists.mockResolvedValue({ exists: true, window: normalWindow(1) })

      const response = await sendOpenInTab()

      expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: "https://example.com/",
        windowId: 1,
      })
      expect(closeWindow).toHaveBeenCalledWith(100, "openInTab")
      expect(removeWindow).toHaveBeenCalledWith(100)
      expect(response).toHaveBeenCalledWith(true)
    })

    it("KO-10: should fall back to the last focused normal window when the source is gone", async () => {
      findWindow.mockResolvedValue(win(100, 1, true))
      windowExists.mockResolvedValue({ exists: false })
      ;(chrome.windows as any).getAll = vi
        .fn()
        .mockResolvedValue([
          normalWindow(2),
          normalWindow(3, false, true),
          normalWindow(4),
        ])
      ;(chrome.windows as any).getLastFocused = vi
        .fn()
        .mockResolvedValue(normalWindow(4))

      await sendOpenInTab()

      expect(chrome.windows.getAll).toHaveBeenCalledWith({
        windowTypes: ["normal"],
      })
      expect(chrome.windows.getLastFocused).toHaveBeenCalledWith({
        windowTypes: ["normal"],
      })
      expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: "https://example.com/",
        windowId: 4,
      })
    })

    it("KO-10b: should skip a last focused window of another incognito state", async () => {
      findWindow.mockResolvedValue(win(100, 1, true))
      windowExists.mockResolvedValue({ exists: false })
      ;(chrome.windows as any).getAll = vi
        .fn()
        .mockResolvedValue([normalWindow(2), normalWindow(3, false, true)])
      // Window 3 was focused last but is incognito, unlike the popup.
      ;(chrome.windows as any).getLastFocused = vi
        .fn()
        .mockResolvedValue(normalWindow(3, false, true))

      await sendOpenInTab()

      expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: "https://example.com/",
        windowId: 2,
      })
    })

    it("KO-11: should not use a popup source window", async () => {
      findWindow.mockResolvedValue(win(100, 50))
      windowExists.mockResolvedValue({
        exists: true,
        window: { id: 50, type: "popup" },
      })
      ;(chrome.windows as any).getAll = vi
        .fn()
        .mockResolvedValue([normalWindow(2)])

      await sendOpenInTab()

      expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: "https://example.com/",
        windowId: 2,
      })
    })

    it("KO-12: should open a new window when no normal window exists", async () => {
      findWindow.mockResolvedValue(undefined)

      const response = await sendOpenInTab()

      expect(chrome.tabs.create).not.toHaveBeenCalled()
      expect(chrome.windows.create).toHaveBeenCalledWith({
        url: "https://example.com/",
        incognito: false,
      })
      expect(closeWindow).toHaveBeenCalledWith(100, "openInTab")
      expect(response).toHaveBeenCalledWith(true)
    })

    it("KO-13: should keep the popup open when the tab cannot be created", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {})
      findWindow.mockResolvedValue(win(100, 1, true))
      windowExists.mockResolvedValue({ exists: true, window: normalWindow(1) })
      vi.mocked(chrome.tabs.create).mockRejectedValueOnce(new Error("failed"))

      const response = await sendOpenInTab()

      expect(closeWindow).not.toHaveBeenCalled()
      expect(removeWindow).not.toHaveBeenCalled()
      expect(response).toHaveBeenCalledWith(false)
      error.mockRestore()
    })
  })

  it("KO-14: canOpenInTab should respond whether the sender's window is in the stack", async () => {
    const { testExports } = await loadServiceWorker()
    const send = async (found: boolean) => {
      findWindow.mockResolvedValueOnce(found ? win(100, 1) : undefined)
      const response = vi.fn()
      testExports.commandFuncs[ServiceWorkerCommand.canOpenInTab](
        undefined,
        { tab: { windowId: 100 } } as chrome.runtime.MessageSender,
        response,
      )
      await vi.waitFor(() => expect(response).toHaveBeenCalled())
      return response
    }

    expect(await send(true)).toHaveBeenCalledWith(true)
    expect(await send(false)).toHaveBeenCalledWith(false)
    expect(findWindow).toHaveBeenCalledWith(100)
  })

  it("KO-15: onHidden should respond true when getting the stack fails", async () => {
    getStack.mockRejectedValueOnce(new Error("stack failed"))
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()
    testExports.commandFuncs[ServiceWorkerCommand.onHidden](
      undefined,
      { tab: { id: 1, windowId: 100 } } as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalledWith(true))
    expect(scheduleClose).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it("KO-16: getActiveTabId should respond undefined when getting the tab fails", async () => {
    getCurrentTab.mockRejectedValueOnce(new Error("tab failed"))
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    const { testExports } = await loadServiceWorker()
    const response = vi.fn()
    testExports.commandFuncs[ServiceWorkerCommand.getActiveTabId](
      undefined,
      {} as chrome.runtime.MessageSender,
      response,
    )

    await vi.waitFor(() => expect(response).toHaveBeenCalled())
    expect(response).toHaveBeenCalledWith(undefined)
    errorSpy.mockRestore()
  })
})

describe("Port connections: side panel host tabs", () => {
  type Updater = (data: { connectedTabs: number[] }) => {
    connectedTabs: number[]
  }

  // Load service_worker with a controllable ServiceWorkerData mock and
  // configure the auto-mocked page action module it uses.
  const setup = async (isSidePanelHostTab: (tabId: number) => unknown) => {
    const update = vi.fn().mockResolvedValue(true)
    vi.doMock("@/services/serviceWorkerData", () => ({
      ServiceWorkerData: {
        init: vi.fn(),
        ready: vi.fn().mockResolvedValue(undefined),
        get: vi.fn(() => ({ connectedTabs: [] })),
        update,
        set: vi.fn(),
      },
    }))

    vi.resetModules()
    const { testExports } = await import("../service_worker")
    const PageAction = await import("@/services/pageAction/serviceWorker")
    vi.mocked(PageAction.isSidePanelHostTab).mockImplementation(
      isSidePanelHostTab as (tabId: number) => Promise<boolean>,
    )
    const handleSidePanelConnect = vi
      .mocked(PageAction.handleSidePanelConnect)
      .mockResolvedValue(undefined)
    const { CONNECTION_APP } = await import("@/services/ipc")
    const createPort = (tabId?: number) =>
      ({
        name: CONNECTION_APP,
        sender: {
          tab: tabId != null ? { id: tabId } : undefined,
          origin: "https://example.com",
        },
        onDisconnect: { addListener: vi.fn() },
      }) as unknown as chrome.runtime.Port

    // Apply the recorded connectedTabs updates in the order they were made.
    const applyUpdates = (initial: number[]) =>
      update.mock.calls.reduce(
        (data, [updater]) => (updater as Updater)(data),
        { connectedTabs: initial },
      ).connectedTabs

    return {
      onConnect: testExports.onConnect,
      onDisconnect: testExports.onDisconnect,
      createPort,
      update,
      handleSidePanelConnect,
      applyUpdates,
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.doUnmock("@/services/serviceWorkerData")
  })

  it("SWC-01: 正常系: 通常のタブの接続は connectedTabs に追加する", async () => {
    const {
      onConnect,
      createPort,
      update,
      handleSidePanelConnect,
      applyUpdates,
    } = await setup(async () => false)

    await onConnect(createPort(10))

    expect(update).toHaveBeenCalledTimes(1)
    expect(applyUpdates([])).toEqual([10])
    expect(handleSidePanelConnect).not.toHaveBeenCalled()
  })

  it("SWC-02: 正常系: サイドパネルのタブ（Vivaldi）の接続はサイドパネルとして扱い、connectedTabs に追加しない", async () => {
    const { onConnect, createPort, update, handleSidePanelConnect } =
      await setup(async () => true)
    const port = createPort(20)

    await onConnect(port)

    expect(handleSidePanelConnect).toHaveBeenCalledWith(port)
    expect(update).not.toHaveBeenCalled()
  })

  it("SWC-03: 正常系: タブの無い接続（Chrome のサイドパネル）はサイドパネルとして扱う", async () => {
    const { onConnect, createPort, update, handleSidePanelConnect } =
      await setup(async () => false)
    const port = createPort()

    await onConnect(port)

    expect(handleSidePanelConnect).toHaveBeenCalledWith(port)
    expect(update).not.toHaveBeenCalled()
  })

  it("SWC-04: 正常系: 通常のタブの切断は connectedTabs から削除する", async () => {
    const { onDisconnect, createPort, applyUpdates } = await setup(
      async () => false,
    )

    await onDisconnect(createPort(10))

    expect(applyUpdates([10, 11])).toEqual([11])
  })

  it("SWC-05: 正常系: サイドパネルのタブの切断では connectedTabs を更新しない", async () => {
    const { onDisconnect, createPort, update } = await setup(async () => true)

    await onDisconnect(createPort(20))

    expect(update).not.toHaveBeenCalled()
  })

  it("SWC-06: 境界値: 初回の判定中に接続と切断が続いても、イベントの順に connectedTabs を更新する", async () => {
    // Emulate the first lookup after the service worker wakes up, which
    // resolves only after the storage is read.
    let resolveLoad!: () => void
    const loading = new Promise<void>((resolve) => {
      resolveLoad = resolve
    })
    const { onConnect, onDisconnect, createPort, update, applyUpdates } =
      await setup(() => loading.then(() => false))

    const connected = onConnect(createPort(10))
    const disconnected = onDisconnect(createPort(10))
    resolveLoad()
    await Promise.all([connected, disconnected])

    expect(update).toHaveBeenCalledTimes(2)
    expect(applyUpdates([])).toEqual([])
  })
})
