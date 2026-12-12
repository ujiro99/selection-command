import { beforeEach, afterEach, vi } from "vitest"
import { setupStorageMocks } from "@/test/setup"

// Mock dependencies
vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn(),
    set: vi.fn(),
    update: vi.fn(),
    getCommands: vi.fn(),
  },
  SESSION_STORAGE_KEY: {
    PA_RECORDING: "pa_recording",
    PA_CONTEXT: "pa_context",
    PA_SIDE_PANEL_PENDING: "pa_side_panel_pending",
  },
}))

vi.mock("@/services/ipc", () => ({
  Ipc: {
    ensureConnection: vi.fn(),
    sendTab: vi.fn(),
  },
  TabCommand: {
    execPageAction: "execPageAction",
    sendWindowSize: "sendWindowSize",
  },
  PortReply: {
    response: "portResponse",
    noReply: "portNoReply",
  },
  IpcNoReplyError: class IpcNoReplyError extends Error {},
}))

vi.mock("@/services/chrome", () => ({
  openPopupWindow: vi.fn(),
  openTab: vi.fn(),
  getCurrentTab: vi.fn(),
  readClipboard: vi.fn(),
}))

vi.mock("@/services/serviceWorkerData", () => ({
  ServiceWorkerData: {
    init: vi.fn(),
    update: vi.fn(),
    get: vi.fn(),
    set: vi.fn(),
  },
}))

vi.mock("@/services/pageAction", () => ({
  RunningStatus: {
    updateTab: vi.fn(),
    initTab: vi.fn(),
    clearTab: vi.fn(),
  },
  getStepTimeout: vi.fn(() => 1000),
  withClearBeforeFirstInput: vi.fn((steps) => steps),
  withClearBeforeIfPossible: vi.fn((step) => step),
}))

vi.mock("@/services/commandMetrics", () => ({
  incrementCommandExecutionCount: vi.fn(),
}))

vi.mock("@/lib/utils", () => ({
  generateRandomID: vi.fn(() => "test-id"),
  isEmpty: vi.fn(),
  isServiceWorker: vi.fn(() => true),
  sleep: vi.fn(),
}))

// Replace only the functions the tests control, keeping the others real.
vi.mock("@/lib/commandGuards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/commandGuards")>()),
  isPageActionCommand: vi.fn(),
}))

vi.mock("@/lib/url", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/url")>()),
  isUrl: vi.fn(),
  isUrlParam: vi.fn(),
  matchesPageActionUrl: vi.fn(),
  needsClipboard: vi.fn(),
}))

vi.mock("@/const", async () => {
  const actual = await vi.importActual("@/const")
  return {
    ...actual,
    PAGE_ACTION_MAX: 10,
    PAGE_ACTION_TIMEOUT: 1000,
    POPUP_TYPE: {
      NORMAL: "normal",
      POPUP: "popup",
    },
    PAGE_ACTION_CONTROL: {
      start: "start",
      end: "end",
      navigate: "navigate",
    },
    PAGE_ACTION_OPEN_MODE: {
      TAB: "tab",
      BACKGROUND_TAB: "background_tab",
      POPUP: "popup",
      WINDOW: "window",
      CURRENT_TAB: "currentTab",
    },
    PAGE_ACTION_EXEC_STATE: {
      Start: "Start",
      Doing: "Doing",
      Done: "Done",
      Failed: "Failed",
      Stop: "Stop",
    },
    PAGE_ACTION_EVENT: {
      input: "input",
      keyboard: "keyboard",
      filePaste: "filePaste",
    },
  }
})

// Import modules after mocking
import { Storage } from "@/services/storage"
import { Ipc } from "@/services/ipc"
import {
  openPopupWindow,
  openTab,
  getCurrentTab,
  readClipboard,
} from "@/services/chrome"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { RunningStatus } from "@/services/pageAction"
import { incrementCommandExecutionCount } from "@/services/commandMetrics"
import { generateRandomID, isEmpty, sleep } from "@/lib/utils"
import { isPageActionCommand } from "@/lib/commandGuards"
import {
  isUrl,
  isUrlParam,
  matchesPageActionUrl,
  needsClipboard,
} from "@/lib/url"
import { resetLastUrl } from "../serviceWorker"

// Get references to mocked functions
export const mockStorage = Storage as any
export const mockIpc = Ipc as any
export const mockServiceWorkerData = ServiceWorkerData as any
export const mockRunningStatus = RunningStatus as any
export const mockOpenPopupWindow = openPopupWindow as any
export const mockOpenTab = openTab as any
export const mockGetCurrentTab = getCurrentTab as any
export const mockReadClipboard = readClipboard as any
export const mockIncrementCommandExecutionCount =
  incrementCommandExecutionCount as any
export const mockGenerateRandomID = generateRandomID as any
export const mockIsEmpty = isEmpty as any
export const mockIsPageActionCommand = isPageActionCommand as any
export const mockIsUrl = isUrl as any
export const mockIsUrlParam = isUrlParam as any
export const mockNeedsClipboard = needsClipboard as any
export const mockMatchesPageActionUrl = matchesPageActionUrl as any
export const mockSleep = sleep as any

// Mock console methods
export const mockConsole = {
  error: vi.spyOn(console, "error").mockImplementation(() => {}),
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
  debug: vi.spyOn(console, "debug").mockImplementation(() => {}),
}

// Setup and cleanup functions
export const setupServiceWorkerTestEnvironment = () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mockConsole.error.mockClear()
    mockConsole.warn.mockClear()
    mockConsole.debug.mockClear()

    // Setup storage mocks
    setupStorageMocks("realistic")

    // Reset default mock implementations
    mockGenerateRandomID.mockReturnValue("test-id")
    mockIsEmpty.mockImplementation((str: string) => !str || str.length === 0)
    mockIsPageActionCommand.mockReturnValue(true)
    mockIsUrl.mockReturnValue(true)
    mockIsUrlParam.mockReturnValue(false)
    mockMatchesPageActionUrl.mockReturnValue(true)
    mockSleep.mockResolvedValue(undefined)
    mockIncrementCommandExecutionCount.mockResolvedValue(undefined)
    mockIpc.ensureConnection.mockResolvedValue(undefined)
    mockIpc.sendTab.mockResolvedValue({ result: true })
    mockRunningStatus.updateTab.mockResolvedValue(undefined)
    mockRunningStatus.initTab.mockResolvedValue(undefined)
    mockRunningStatus.clearTab.mockResolvedValue(undefined)
    mockServiceWorkerData.init.mockReturnValue(undefined)
    mockServiceWorkerData.update.mockResolvedValue(true)
    mockServiceWorkerData.get.mockReturnValue({ pageActionStop: false })
    mockServiceWorkerData.set.mockResolvedValue(undefined)

    // Setup Chrome tabs API mocks
    global.chrome.tabs.query = vi.fn()
    global.chrome.tabs.update = vi.fn()
    global.chrome.tabs.create = vi.fn()
    global.chrome.tabs.remove = vi.fn()
    global.chrome.windows.create = vi.fn()

    // Reset lastUrl for onTabUpdated tests
    resetLastUrl()
  })

  afterEach(() => {
    vi.useRealTimers()
  })
}
