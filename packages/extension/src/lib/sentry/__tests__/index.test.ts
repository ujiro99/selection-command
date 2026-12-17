import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { POPUP_ENABLED } from "@/const"
import { STORAGE_KEY } from "@/services/storage/const"
import { initSentry, Sentry, TestUtils } from "@/lib/sentry"

// Create a mutable mock for @/const
const mockIsDebug = { value: false }
vi.mock("@/const", () => ({
  get isDebug() {
    return mockIsDebug.value
  },
  POPUP_ENABLED: {
    ENABLE: "Enable",
    DISABLE: "Disable",
  },
}))

// Create dedicated mocks for this test file
const mockChromeStorageSync = {
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  clear: vi.fn(),
}

const mockChromeStorageLocal = {
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  clear: vi.fn(),
}

const mockChromeStorageOnChanged = {
  addListener: vi.fn(),
  removeListener: vi.fn(),
  hasListener: vi.fn(),
}

// Mock global chrome object
global.chrome = {
  storage: {
    sync: mockChromeStorageSync,
    local: mockChromeStorageLocal,
    onChanged: mockChromeStorageOnChanged,
  },
  runtime: {
    sendMessage: vi.fn(),
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    getURL: vi.fn(),
    id: "test-extension-id",
  },
  tabs: {
    query: vi.fn(),
    sendMessage: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  contextMenus: {
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    removeAll: vi.fn(),
  },
  i18n: {
    getMessage: vi.fn((key: string) => key),
    getUILanguage: vi.fn(() => "en"),
  },
} as any

// Global references to mock objects
let mockSentryClient: any
let mockSentryScope: any

// Mock the @sentry/browser module completely
vi.mock("@sentry/browser", async () => {
  // Create mock objects inside the factory
  const clientMock = {
    init: vi.fn(),
  }

  const scopeMock = {
    setClient: vi.fn(),
    captureException: vi.fn(),
    captureMessage: vi.fn(),
  }

  // Return completely mocked implementations
  return {
    BrowserClient: vi.fn(() => {
      mockSentryClient = clientMock
      return clientMock
    }),
    defaultStackParser: {},
    getDefaultIntegrations: vi.fn(() => []),
    makeFetchTransport: vi.fn(),
    Scope: vi.fn(() => {
      mockSentryScope = scopeMock
      return scopeMock
    }),
    ErrorEvent: class MockErrorEvent {},
  }
})

describe("Sentry Initialization Control Tests", () => {
  beforeEach(() => {
    // Clear only call history, not implementations
    if (mockSentryClient?.init) mockSentryClient.init.mockClear()
    if (mockSentryScope?.setClient) mockSentryScope.setClient.mockClear()
    if (mockSentryScope?.captureException)
      mockSentryScope.captureException.mockClear()
    if (mockSentryScope?.captureMessage)
      mockSentryScope.captureMessage.mockClear()
    mockChromeStorageSync.get.mockClear()

    // Reset to default state
    mockIsDebug.value = false
    TestUtils.reset()

    // Set default mock for chrome.storage.sync.get to prevent undefined errors
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: {
        pageRules: [],
      },
    })

    // Set default window.location.href
    Object.defineProperty(window, "location", {
      value: { href: "https://example.com/test" },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("ST-01-a: Sentry initialization should be skipped in debug builds", () => {
    it("should not initialize Sentry when isDebug=true", async () => {
      // Arrange
      mockIsDebug.value = true

      // Act
      await initSentry()

      // Assert - Since debug mode skips initialization completely, Sentry should not be initialized
      expect(TestUtils.isInitialized()).toBe(false)
    })
  })

  describe("ST-01-b: Initialization should be skipped when pageRule setting has popupEnabled=false", () => {
    it("should not initialize Sentry when popupEnabled=false", async () => {
      // Arrange
      const mockUserSettings = {
        [STORAGE_KEY.USER]: {
          pageRules: [
            {
              urlPattern: "//example.com",
              popupEnabled: POPUP_ENABLED.DISABLE,
            },
          ],
        },
      }
      mockChromeStorageSync.get.mockResolvedValueOnce(mockUserSettings)

      // Mock current URL
      Object.defineProperty(window, "location", {
        value: { href: "https://example.com/test" },
        writable: true,
      })

      // Act
      await initSentry()

      // Assert
      expect(TestUtils.isInitialized()).toBe(false)
      expect(mockChromeStorageSync.get).toHaveBeenCalledWith([
        `${STORAGE_KEY.USER}`,
        `${STORAGE_KEY.PRIVACY}`,
      ])
    })

    it("should initialize Sentry on pages that do not match pageRules", async () => {
      // Arrange
      const mockUserSettings = {
        [STORAGE_KEY.USER]: {
          pageRules: [
            {
              urlPattern: "//example.com",
              popupEnabled: POPUP_ENABLED.DISABLE,
            },
          ],
        },
      }
      mockChromeStorageSync.get.mockResolvedValueOnce(mockUserSettings)

      // Mock current URL (different domain)
      Object.defineProperty(window, "location", {
        value: { href: "https://other.com/test" },
        writable: true,
      })

      // Act
      await initSentry()

      // Assert
      expect(mockSentryClient.init).toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(true)
      expect(mockChromeStorageSync.get).toHaveBeenCalledWith([
        `${STORAGE_KEY.USER}`,
        `${STORAGE_KEY.PRIVACY}`,
      ])
    })
  })

  describe("ST-01-c: Sentry client should be properly initialized under normal conditions", () => {
    it("should initialize Sentry when not in debug build and not restricted by pageRules", async () => {
      // Arrange
      const mockUserSettings = {
        [STORAGE_KEY.USER]: {
          pageRules: [],
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(mockUserSettings)

      // Act
      await initSentry()

      // Assert
      expect(mockSentryClient.init).toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(true)
      expect(mockChromeStorageSync.get).toHaveBeenCalledWith([
        `${STORAGE_KEY.USER}`,
        `${STORAGE_KEY.PRIVACY}`,
      ])
    })

    it("should not initialize Sentry when configuration retrieval fails", async () => {
      // Arrange
      vi.spyOn(console, "warn").mockImplementation(() => {})
      mockChromeStorageSync.get.mockRejectedValue(new Error("Storage error"))

      // Act
      await initSentry()

      // Assert: without the settings, the user's choice is unknown.
      expect(mockSentryClient.init).not.toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(false)
    })
  })

  describe("ST-01-d: Sentry should follow the error report setting", () => {
    type OnChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => void

    // The listener registered by the latest initSentry call.
    const lastOnChanged = (): OnChanged =>
      mockChromeStorageOnChanged.addListener.mock.calls.at(-1)?.[0]

    const changeSetting = (errorReportEnabled: boolean) =>
      lastOnChanged()(
        { [STORAGE_KEY.PRIVACY]: { newValue: { errorReportEnabled } } },
        "sync",
      )

    beforeEach(() => {
      mockChromeStorageOnChanged.addListener.mockClear()
    })

    it("should not initialize Sentry when the user turned error reports off", async () => {
      mockChromeStorageSync.get.mockResolvedValue({
        [STORAGE_KEY.USER]: { pageRules: [] },
        [STORAGE_KEY.PRIVACY]: { errorReportEnabled: false },
      })

      await initSentry()

      expect(mockSentryClient.init).not.toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(false)
    })

    it("should initialize Sentry while only usage data is turned off", async () => {
      mockChromeStorageSync.get.mockResolvedValue({
        [STORAGE_KEY.USER]: { pageRules: [] },
        [STORAGE_KEY.PRIVACY]: {
          analyticsEnabled: false,
          commandCountEnabled: false,
        },
      })

      await initSentry()

      expect(mockSentryClient.init).toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(true)
    })

    it("should initialize Sentry before any choice is saved", async () => {
      mockChromeStorageSync.get.mockResolvedValue({
        [STORAGE_KEY.USER]: { pageRules: [] },
      })

      await initSentry()

      expect(mockSentryClient.init).toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(true)
    })

    it("should stop reporting once the setting is turned off, and resume when turned back on", async () => {
      await initSentry()

      changeSetting(false)
      Sentry.captureException(new Error("while off"))
      expect(mockSentryScope.captureException).not.toHaveBeenCalled()

      changeSetting(true)
      Sentry.captureException(new Error("while on"))
      expect(mockSentryScope.captureException).toHaveBeenCalledTimes(1)
    })

    it("should initialize Sentry once the setting is turned back on", async () => {
      mockChromeStorageSync.get.mockResolvedValue({
        [STORAGE_KEY.USER]: { pageRules: [] },
        [STORAGE_KEY.PRIVACY]: { errorReportEnabled: false },
      })
      await initSentry()
      expect(mockSentryClient.init).not.toHaveBeenCalled()

      mockChromeStorageSync.get.mockResolvedValue({
        [STORAGE_KEY.USER]: { pageRules: [] },
        [STORAGE_KEY.PRIVACY]: { errorReportEnabled: true },
      })
      lastOnChanged()(
        {
          [STORAGE_KEY.PRIVACY]: {
            oldValue: { errorReportEnabled: false },
            newValue: { errorReportEnabled: true },
          },
        },
        "sync",
      )
      await vi.waitFor(() => expect(TestUtils.isInitialized()).toBe(true))

      Sentry.captureException(new Error("after turned on"))
      expect(mockSentryScope.captureException).toHaveBeenCalledTimes(1)
    })

    it("should follow a change made while the settings are being read", async () => {
      // The read returns the settings from before the user turned it off.
      mockChromeStorageSync.get.mockImplementation(async () => {
        changeSetting(false)
        return { [STORAGE_KEY.USER]: { pageRules: [] } }
      })

      await initSentry()

      expect(mockSentryClient.init).not.toHaveBeenCalled()
      expect(TestUtils.isInitialized()).toBe(false)
    })

    it("should ignore changes of other keys and storage areas", async () => {
      await initSentry()

      lastOnChanged()(
        { [STORAGE_KEY.PRIVACY]: { newValue: { errorReportEnabled: false } } },
        "local",
      )
      // The user settings no longer hold the choice.
      lastOnChanged()(
        { [STORAGE_KEY.USER]: { newValue: { errorReportEnabled: false } } },
        "sync",
      )
      lastOnChanged()({ other: { newValue: 1 } }, "sync")
      Sentry.captureException(new Error("still on"))

      expect(mockSentryScope.captureException).toHaveBeenCalledTimes(1)
    })
  })
})

describe("Sentry Error Capture Tests", () => {
  beforeEach(() => {
    // Clear only call history, not implementations
    if (mockSentryClient?.init) mockSentryClient.init.mockClear()
    if (mockSentryScope?.setClient) mockSentryScope.setClient.mockClear()
    if (mockSentryScope?.captureException)
      mockSentryScope.captureException.mockClear()
    if (mockSentryScope?.captureMessage)
      mockSentryScope.captureMessage.mockClear()
    mockChromeStorageSync.get.mockClear()

    // Reset to default state
    mockIsDebug.value = false
    TestUtils.reset()

    // Set default mock for chrome.storage.sync.get to prevent undefined errors
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: {
        pageRules: [],
      },
    })

    // Set default window.location.href
    Object.defineProperty(window, "location", {
      value: { href: "https://example.com/test" },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("ST-02-a: Exceptions in synchronous processing should be correctly captured", () => {
    it("should send exceptions from synchronous functions to Sentry", async () => {
      // Arrange
      const testError = new Error("Synchronous error")

      // Initialize Sentry first
      await initSentry()

      // Act
      try {
        throw testError
      } catch (error) {
        Sentry.captureException(error as Error)
      }

      // Assert
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(testError)
    })

    it("should capture DOM manipulation errors", async () => {
      // Arrange
      const domError = new DOMException("Element not found", "NotFoundError")

      // Initialize Sentry first
      await initSentry()

      // Act
      Sentry.captureException(domError as Error)

      // Assert
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(domError)
    })
  })

  describe("ST-02-b: Exceptions in asynchronous processing should be correctly captured", () => {
    it("should capture Promise rejections", async () => {
      // Arrange
      const asyncError = new Error("Async error")

      // Initialize Sentry first
      await initSentry()

      // Act
      try {
        await Promise.reject(asyncError)
      } catch (error) {
        Sentry.captureException(error as Error)
      }

      // Assert
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(asyncError)
    })

    it("should capture exceptions in async/await functions", async () => {
      // Arrange
      const asyncFunctionError = new Error("Async function error")
      const asyncFunction = async () => {
        throw asyncFunctionError
      }

      // Initialize Sentry first
      await initSentry()

      // Act
      try {
        await asyncFunction()
      } catch (error) {
        Sentry.captureException(error as Error)
      }

      // Assert
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(
        asyncFunctionError,
      )
    })
  })
})

describe("Sentry Privacy Protection Tests", () => {
  beforeEach(() => {
    // Clear only call history, not implementations
    if (mockSentryClient?.init) mockSentryClient.init.mockClear()
    if (mockSentryScope?.setClient) mockSentryScope.setClient.mockClear()
    if (mockSentryScope?.captureException)
      mockSentryScope.captureException.mockClear()
    if (mockSentryScope?.captureMessage)
      mockSentryScope.captureMessage.mockClear()
    mockChromeStorageSync.get.mockClear()

    // Reset to default state
    mockIsDebug.value = false
    TestUtils.reset()

    // Set default mock for chrome.storage.sync.get to prevent undefined errors
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: {
        pageRules: [],
      },
    })

    // Set default window.location.href
    Object.defineProperty(window, "location", {
      value: { href: "https://example.com/test" },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("ST-03: Page URLs should be reduced to their origin", () => {
    it.each([
      [
        "https://example.com/path?param1=value1&param2=value2",
        "https://example.com",
      ],
      ["https://example.com/path#section1", "https://example.com"],
      ["https://example.com/search/selected%20text", "https://example.com"],
      ["http://localhost:3000/a?b=c", "http://localhost:3000"],
      ["file:///Users/name/selected.html", "file:"],
      ["data:text/plain,selected", "data:"],
    ])("should reduce %s to %s", (originalUrl, expectedUrl) => {
      expect(TestUtils.sanitizeUrl(originalUrl)).toBe(expectedUrl)
    })

    it("should keep the path of extension URLs but not their parameters", () => {
      expect(
        TestUtils.sanitizeUrl(
          "chrome-extension://abc/src/options_page.html?q=1#x",
        ),
      ).toBe("chrome-extension://abc/src/options_page.html")
    })

    it("should reduce the Referer header to its origin", () => {
      const event = {
        request: {
          url: "https://example.com/page",
          headers: {
            Referer: "https://example.com/search?q=secret",
            "User-Agent": "UA",
          },
        },
      } as any

      const result = TestUtils.customBeforeSend(event)

      expect(result?.request?.headers).toEqual({
        Referer: "https://example.com",
        "User-Agent": "UA",
      })
    })

    it("should drop a Referer header that is not a valid URL", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {})
      const event = {
        request: { headers: { Referer: "not a url" } },
      } as any

      const result = TestUtils.customBeforeSend(event)

      expect(result?.request?.headers).toEqual({})
    })

    it("should reduce URLs inside error messages", () => {
      const event = {
        message: "Request to https://example.com/search?q=secret failed",
        exception: {
          values: [
            {
              type: "Error",
              value:
                "Failed to load (https://example.com/a/secret) and chrome-extension://abc/x.css?v=1",
            },
          ],
        },
      } as any

      const result = TestUtils.customBeforeSend(event)

      expect(result?.message).toBe("Request to https://example.com failed")
      expect(result?.exception?.values?.[0].value).toBe(
        "Failed to load (https://example.com) and chrome-extension://abc/x.css",
      )
    })

    it("should not leave the parts of a URL after a quote or a parenthesis", () => {
      // encodeURIComponent keeps ' ( ) as they are.
      const event = {
        exception: {
          values: [
            {
              type: "Error",
              value:
                "Failed to open https://www.google.com/search?q=what's+(this)+[x]{y}. Retry 'https://example.com/a?q=it's',",
            },
          ],
        },
      } as any

      const result = TestUtils.customBeforeSend(event)

      expect(result?.exception?.values?.[0].value).toBe(
        "Failed to open https://www.google.com. Retry 'https://example.com',",
      )
    })

    it("should reduce URLs inside the extra data and the exception type", () => {
      const event = {
        exception: {
          values: [
            {
              type: "Failed https://example.com/search?q=secret",
              value: "Object captured as exception with keys: message",
            },
          ],
        },
        extra: {
          __serialized__: {
            message: "Cannot open https://example.com/search?q=secret",
            urls: ["https://example.com/a/secret"],
            count: 1,
          },
        },
      } as any

      const result = TestUtils.customBeforeSend(event)

      expect(result?.exception?.values?.[0].type).toBe(
        "Failed https://example.com",
      )
      expect(result?.extra).toEqual({
        __serialized__: {
          message: "Cannot open https://example.com",
          urls: ["https://example.com"],
          count: 1,
        },
      })
    })

    it("should reduce the page URLs of stack frames", () => {
      const event = {
        exception: {
          values: [
            {
              type: "Error",
              value: "boom",
              stacktrace: {
                frames: [
                  {
                    filename: "https://example.com/search?q=secret",
                    abs_path: "https://example.com/search?q=secret",
                  },
                  { filename: "chrome-extension://abc/assets/index.js" },
                  { filename: "<anonymous>" },
                ],
              },
            },
          ],
        },
      } as any

      const result = TestUtils.customBeforeSend(event)

      expect(result?.exception?.values?.[0].stacktrace?.frames).toEqual([
        { filename: "https://example.com", abs_path: "https://example.com" },
        { filename: "chrome-extension://abc/assets/index.js" },
        { filename: "<anonymous>" },
      ])
    })
  })
})

describe("Sentry Performance Tests", () => {
  beforeEach(() => {
    // Clear only call history, not implementations
    if (mockSentryClient?.init) mockSentryClient.init.mockClear()
    if (mockSentryScope?.setClient) mockSentryScope.setClient.mockClear()
    if (mockSentryScope?.captureException)
      mockSentryScope.captureException.mockClear()
    if (mockSentryScope?.captureMessage)
      mockSentryScope.captureMessage.mockClear()
    mockChromeStorageSync.get.mockClear()

    // Reset to default state
    mockIsDebug.value = false
    TestUtils.reset()

    // Set default mock for chrome.storage.sync.get to prevent undefined errors
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: {
        pageRules: [],
      },
    })

    // Set default window.location.href
    Object.defineProperty(window, "location", {
      value: { href: "https://example.com/test" },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("ST-04-a: Impact of Sentry initialization on extension startup time should be within acceptable range", () => {
    it("should complete Sentry initialization in under 100ms", async () => {
      // Arrange
      const mockUserSettings = {
        [STORAGE_KEY.USER]: {
          pageRules: [],
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(mockUserSettings)

      // Mock performance measurement
      const performanceMark = vi.fn()
      const performanceMeasure = vi.fn().mockReturnValue({ duration: 50 })
      Object.defineProperty(performance, "mark", { value: performanceMark })
      Object.defineProperty(performance, "measure", {
        value: performanceMeasure,
      })

      // Act
      const startTime = performance.now()
      await initSentry()
      const endTime = performance.now()
      const duration = endTime - startTime

      // Assert
      console.log(`Sentry initialization took ${duration.toFixed(2)}ms`)
      expect(duration).toBeLessThan(100)
    })

    it("should execute settings loading asynchronously", async () => {
      // Arrange
      let settingsCallTime: number
      mockChromeStorageSync.get.mockImplementation(async () => {
        settingsCallTime = performance.now()
        // Simulate async delay
        await new Promise((resolve) => setTimeout(resolve, 10))
        return {
          [STORAGE_KEY.USER]: {
            pageRules: [],
          },
        }
      })

      // Act
      const startTime = performance.now()
      await initSentry()

      // Assert
      expect(settingsCallTime!).toBeGreaterThan(startTime)
      expect(mockChromeStorageSync.get).toHaveBeenCalledTimes(1)
    })

    it("should not include blocking operations in initialization", async () => {
      // Arrange
      const mockUserSettings = {
        [STORAGE_KEY.USER]: {
          pageRules: [],
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(mockUserSettings)

      // Mock to check if initialization is non-blocking
      let otherTaskCompleted = false
      const otherTask = async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        otherTaskCompleted = true
      }

      // Act
      const { initSentry } = await import("@/lib/sentry")
      const initPromise = initSentry()
      const otherPromise = otherTask()

      await Promise.all([initPromise, otherPromise])

      // Assert
      expect(otherTaskCompleted).toBe(true)
    })
  })

  describe("ST-04-b: Error transmission processing should not affect UI responsiveness", () => {
    it("should execute error transmission asynchronously", async () => {
      // Arrange
      const testError = new Error("Test error")
      let mockCallCompleted = false

      // Initialize Sentry first
      await initSentry()

      // Mock the underlying captureException to track execution
      mockSentryScope.captureException.mockImplementation(() => {
        // Simulate the synchronous part completing immediately
        mockCallCompleted = true
        // Note: In real Sentry, the actual network request happens asynchronously
        // but the captureException call itself returns immediately
      })

      // Act
      const startTime = performance.now()
      Sentry.captureException(testError)
      const immediateTime = performance.now()

      // Assert
      // Check that the call returns immediately (non-blocking)
      expect(immediateTime - startTime).toBeLessThan(10)

      // Verify that the mock was called
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(testError)
      expect(mockCallCompleted).toBe(true)
    })

    it("should not degrade performance when multiple errors occur simultaneously", async () => {
      // Arrange
      const errors = Array.from(
        { length: 10 },
        (_, i) => new Error(`Error ${i + 1}`),
      )

      // Initialize Sentry first
      await initSentry()

      // Mock captureException - since it's synchronous, no return value needed
      mockSentryScope.captureException.mockImplementation(() => {
        // In real Sentry, this would be immediate and non-blocking
        // The actual network sending happens in the background
      })

      // Act
      const startTime = performance.now()
      errors.forEach((error) => {
        Sentry.captureException(error)
      })
      const endTime = performance.now()
      const totalTime = endTime - startTime

      // Assert
      // All calls should complete very quickly since they're synchronous
      expect(totalTime).toBeLessThan(10) // Should be nearly instant
      expect(mockSentryScope.captureException).toHaveBeenCalledTimes(10)

      // Verify all errors were captured
      errors.forEach((error, index) => {
        expect(mockSentryScope.captureException).toHaveBeenNthCalledWith(
          index + 1,
          error,
        )
      })
    })

    it("should not block UI due to network delays", async () => {
      // Arrange
      const networkDelay = 500 // 500ms network delay

      // Initialize Sentry first
      await initSentry()

      // Track when the mock captureException is called
      let mockCaptureStarted = false
      mockSentryScope.captureException.mockImplementation(() => {
        mockCaptureStarted = true
        // Simulate async processing without blocking the main thread
        setTimeout(() => {
          // This represents the actual network request happening asynchronously
        }, networkDelay)
      })

      let uiTaskCompleted = false
      const simulateUITask = async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
        uiTaskCompleted = true
      }

      // Act
      const callStartTime = performance.now()
      Sentry.captureException(new Error("Network error"))
      const callEndTime = performance.now()

      const uiPromise = simulateUITask()

      // Wait for UI task to complete
      await uiPromise

      // Assert
      // Sentry.captureException should return immediately (non-blocking)
      expect(callEndTime - callStartTime).toBeLessThan(10)

      // UI task should complete without being blocked
      expect(uiTaskCompleted).toBe(true)

      // The underlying Sentry scope should have been called
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(
        expect.any(Error),
      )
      expect(mockCaptureStarted).toBe(true)
    })
  })
})

describe("Sentry Null Error Filtering Tests", () => {
  beforeEach(() => {
    if (mockSentryClient?.init) mockSentryClient.init.mockClear()
    if (mockSentryScope?.captureException)
      mockSentryScope.captureException.mockClear()
    mockIsDebug.value = false
    TestUtils.reset()
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: { pageRules: [] },
    })
    Object.defineProperty(window, "location", {
      value: { href: "https://example.com/test" },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("ST-NULL-01: Sentry.captureException should ignore null/undefined errors", () => {
    it("should not capture null errors", async () => {
      await initSentry()
      Sentry.captureException(null)
      expect(mockSentryScope.captureException).not.toHaveBeenCalled()
    })

    it("should not capture undefined errors", async () => {
      await initSentry()
      Sentry.captureException(undefined)
      expect(mockSentryScope.captureException).not.toHaveBeenCalled()
    })

    it("should still capture non-null errors", async () => {
      await initSentry()
      const err = new Error("real error")
      Sentry.captureException(err)
      expect(mockSentryScope.captureException).toHaveBeenCalledWith(err)
    })
  })

  describe("ST-NULL-02: customBeforeSend should filter out null/empty error messages", () => {
    it("should return null when exception value is 'null'", () => {
      const event = {
        exception: { values: [{ value: "null", type: "Error" }] },
      } as any
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should return null when exception value is empty string", () => {
      const event = {
        exception: { values: [{ value: "", type: "Error" }] },
      } as any
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should return null when exception value is null", () => {
      const event = {
        exception: { values: [{ value: null, type: "Error" }] },
      } as any
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should pass through events with meaningful error messages", () => {
      const event = {
        exception: {
          values: [{ value: "Something went wrong", type: "Error" }],
        },
      } as any
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should pass through events with no exception data", () => {
      const event = {} as any
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })
  })
})

describe("Sentry Page Error Filtering Tests", () => {
  const eventWithFrames = (filenames: string[]) =>
    ({
      exception: {
        values: [
          {
            value: "Something went wrong",
            type: "Error",
            stacktrace: {
              frames: filenames.map((filename) => ({ filename })),
            },
          },
        ],
      },
    }) as any

  describe("ST-FILTER-01: customBeforeSend should drop errors with no extension frame", () => {
    it("should return null when all frames come from the host page", () => {
      const event = eventWithFrames([
        "https://example.com/app.js",
        "https://cdn.example.com/vendor.js",
      ])
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should pass through when page and extension frames are mixed", () => {
      const event = eventWithFrames([
        "https://example.com/app.js",
        "chrome-extension://nlnhbibaommoelemmdfnkjkgoppkohje/assets/index.js",
      ])
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should pass through when all frames come from the extension", () => {
      const event = eventWithFrames([
        "chrome-extension://nlnhbibaommoelemmdfnkjkgoppkohje/assets/index.js",
      ])
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should pass through extension frames from other browsers", () => {
      const mozEvent = eventWithFrames(["moz-extension://abc/assets/index.js"])
      expect(TestUtils.customBeforeSend(mozEvent)).not.toBeNull()

      const safariEvent = eventWithFrames([
        "safari-web-extension://abc/assets/index.js",
      ])
      expect(TestUtils.customBeforeSend(safariEvent)).not.toBeNull()
    })

    it("should pass through events without stack frames", () => {
      const event = {
        exception: {
          values: [{ value: "string rejection", type: "Error" }],
        },
      } as any
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should fall back to abs_path when filename is missing or empty", () => {
      const pageEvent = {
        exception: {
          values: [
            {
              value: "Something went wrong",
              type: "Error",
              stacktrace: {
                frames: [{ abs_path: "https://example.com/app.js" }],
              },
            },
          ],
        },
      } as any
      expect(TestUtils.customBeforeSend(pageEvent)).toBeNull()

      const extensionEvent = {
        exception: {
          values: [
            {
              value: "Something went wrong",
              type: "Error",
              stacktrace: {
                frames: [
                  {
                    filename: "",
                    abs_path: "chrome-extension://abc/assets/index.js",
                  },
                ],
              },
            },
          ],
        },
      } as any
      expect(TestUtils.customBeforeSend(extensionEvent)).not.toBeNull()
    })

    it("should pass through when the frames array is empty", () => {
      const event = eventWithFrames([])
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should still drop 'Extension context invalidated' errors from extension frames", () => {
      const event = eventWithFrames(["chrome-extension://abc/assets/index.js"])
      event.exception.values[0].value = "Extension context invalidated."
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should pass through when no frame has a URL", () => {
      const event = eventWithFrames(["<anonymous>", "[native code]", ""])
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should ignore non-URL frames when judging the origin", () => {
      const event = eventWithFrames([
        "<anonymous>",
        "https://example.com/app.js",
      ])
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should pass through when only one chained exception has an extension frame", () => {
      const event = {
        exception: {
          values: [
            {
              value: "cause",
              type: "Error",
              stacktrace: {
                frames: [{ filename: "https://example.com/app.js" }],
              },
            },
            {
              value: "Something went wrong",
              type: "Error",
              stacktrace: {
                frames: [
                  { filename: "chrome-extension://abc/assets/index.js" },
                ],
              },
            },
          ],
        },
      } as any
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should still sanitize URLs of events that are kept", () => {
      const event = {
        ...eventWithFrames(["chrome-extension://abc/assets/index.js"]),
        request: { url: "https://example.com/path?token=secret#hash" },
        extra: { url: "https://example.com/other?q=1" },
        tags: { url: "https://example.com/path?token=secret", other: "x" },
      } as any
      const result = TestUtils.customBeforeSend(event)
      expect(result).not.toBeNull()
      expect(result?.request?.url).toBe("https://example.com")
      expect(result?.extra?.url).toBe("https://example.com")
      expect(result?.tags).toEqual({ other: "x" })
    })
  })

  describe("ST-FILTER-02: customBeforeSend should drop known environment errors", () => {
    const eventWithMessage = (value: string) => {
      const event = eventWithFrames(["chrome-extension://abc/assets/index.js"])
      event.exception.values[0].value = value
      return event
    }

    // Linked errors: causes come first, the thrown error last.
    const chainedEvent = (cause: string, thrown: string) => {
      const event = eventWithMessage(thrown)
      event.exception.values.unshift({ value: cause, type: "TypeError" })
      return event
    }

    it.each([
      "Could not establish connection. Receiving end does not exist.",
      "The browser is shutting down.",
      "Failed to fetch",
      "Invalid XPath: //div[text()='selected text'",
    ])("should return null for %s", (message) => {
      expect(TestUtils.customBeforeSend(eventWithMessage(message))).toBeNull()
    })

    it("should return null for an invalid XPath wrapped by another error", () => {
      const event = chainedEvent(
        "Invalid XPath: //div[",
        "Step execution failed",
      )
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should pass through wrapped fetch errors with context", () => {
      const event = eventWithMessage(
        "Failed to fetch AI services from https://example.com: HTTP 500",
      )
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should pass through unrelated errors", () => {
      const event = eventWithMessage("Cannot read properties of null")
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should pass through a wrapped error whose cause is a bare fetch error", () => {
      const event = chainedEvent(
        "Failed to fetch",
        "Failed to load CSS file: assets/index.css",
      )
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })

    it("should drop a wrapped error whose cause is a known environment error", () => {
      const event = chainedEvent(
        "Extension context invalidated.",
        "Failed to read settings",
      )
      expect(TestUtils.customBeforeSend(event)).toBeNull()
    })

    it("should pass through storage access errors so that their fix can be verified", () => {
      const event = eventWithMessage(
        "Access to storage is not allowed from this context.",
      )
      expect(TestUtils.customBeforeSend(event)).not.toBeNull()
    })
  })
})

describe("Sentry Configuration Management Tests", () => {
  beforeEach(() => {
    // Clear only call history, not implementations
    if (mockSentryClient?.init) mockSentryClient.init.mockClear()
    if (mockSentryScope?.setClient) mockSentryScope.setClient.mockClear()
    if (mockSentryScope?.captureException)
      mockSentryScope.captureException.mockClear()
    if (mockSentryScope?.captureMessage)
      mockSentryScope.captureMessage.mockClear()
    mockChromeStorageSync.get.mockClear()

    // Reset to default state
    mockIsDebug.value = false
    TestUtils.reset()

    // Set default mock for chrome.storage.sync.get to prevent undefined errors
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: {
        pageRules: [],
      },
    })

    // Set default window.location.href
    Object.defineProperty(window, "location", {
      value: { href: "https://example.com/test" },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("ST-05-a: Configuration retrieval from STORAGE_KEY.USER via chrome.storage.sync.get() should work correctly", () => {
    it("should retrieve valid configuration data", async () => {
      // Arrange
      const mockStorageData = {
        [STORAGE_KEY.USER]: {
          pageRules: [
            {
              urlPattern: "*://example.com/*",
              popupEnabled: POPUP_ENABLED.ENABLE,
            },
          ],
          commands: [],
          shortcuts: {},
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(mockStorageData)

      // Act
      const result = await chrome.storage.sync.get([STORAGE_KEY.USER])
      const userSettings = result[STORAGE_KEY.USER] as any

      // Assert
      expect(userSettings).toEqual(mockStorageData[STORAGE_KEY.USER])
      expect(userSettings.pageRules).toHaveLength(1)
      expect(userSettings.pageRules[0].popupEnabled).toBe(POPUP_ENABLED.ENABLE)
      expect(mockChromeStorageSync.get).toHaveBeenCalledWith([STORAGE_KEY.USER])
    })

    it("should work correctly even with empty configuration data", async () => {
      // Arrange
      const emptyStorageData = {
        [STORAGE_KEY.USER]: {
          pageRules: [],
          commands: [],
          shortcuts: {},
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(emptyStorageData)

      // Act
      const result = await chrome.storage.sync.get([STORAGE_KEY.USER])
      const userSettings = result[STORAGE_KEY.USER] as any

      // Assert
      expect(userSettings).toEqual(emptyStorageData[STORAGE_KEY.USER])
      expect(Array.isArray(userSettings.pageRules)).toBe(true)
      expect(userSettings.pageRules).toHaveLength(0)
    })

    it("should call chrome.storage.sync.get correctly", async () => {
      // Arrange
      const mockStorageData = {
        [STORAGE_KEY.USER]: {
          pageRules: [],
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(mockStorageData)

      // Act
      await chrome.storage.sync.get([STORAGE_KEY.USER])
      await chrome.storage.sync.get([STORAGE_KEY.USER])

      // Assert
      expect(mockChromeStorageSync.get).toHaveBeenCalledTimes(2)
      expect(mockChromeStorageSync.get).toHaveBeenCalledWith([STORAGE_KEY.USER])
    })
  })

  describe("ST-05-b: Sentry initialization state should be appropriately updated when settings change", () => {
    it("should update Sentry state when pageRule is added", async () => {
      // Arrange
      const initialStorageData = {
        [`${STORAGE_KEY.USER}`]: {
          pageRules: [],
        },
      }
      const updatedStorageData = {
        [`${STORAGE_KEY.USER}`]: {
          pageRules: [
            {
              urlPattern: "//example.com",
              popupEnabled: POPUP_ENABLED.DISABLE,
            },
          ],
        },
      }

      mockChromeStorageSync.get
        .mockResolvedValueOnce(initialStorageData)
        .mockResolvedValueOnce(updatedStorageData)

      // Mock URL to match the new rule
      Object.defineProperty(window, "location", {
        value: { href: "https://example.com/test" },
        writable: true,
      })

      // Act
      await initSentry() // First initialization
      expect(TestUtils.isInitialized()).toBe(true)
      await initSentry() // Second initialization after settings change
      expect(TestUtils.isInitialized()).toBe(false)

      // Assert
      expect(mockChromeStorageSync.get).toHaveBeenCalledTimes(2)
      expect(mockChromeStorageSync.get).toHaveBeenCalledWith([
        `${STORAGE_KEY.USER}`,
        `${STORAGE_KEY.PRIVACY}`,
      ])
      // Verify that second call respects the new pageRule
    })

    it("should update Sentry state when pageRule is removed", async () => {
      // Arrange
      const initialStorageData = {
        [STORAGE_KEY.USER]: {
          pageRules: [
            {
              urlPattern: "//example.com/",
              popupEnabled: POPUP_ENABLED.DISABLE,
            },
          ],
        },
      }
      const updatedStorageData = {
        [STORAGE_KEY.USER]: {
          pageRules: [],
        },
      }

      mockChromeStorageSync.get
        .mockResolvedValueOnce(initialStorageData)
        .mockResolvedValueOnce(updatedStorageData)

      // Mock URL that was previously disabled
      Object.defineProperty(window, "location", {
        value: { href: "https://example.com/test" },
        writable: true,
      })

      // Act
      await initSentry() // First initialization (should be skipped)
      expect(TestUtils.isInitialized()).toBe(false)
      await initSentry() // Second initialization (should work)
      expect(TestUtils.isInitialized()).toBe(true)

      // Assert
      expect(mockChromeStorageSync.get).toHaveBeenCalledTimes(2)
    })
  })

  describe("ST-05-c: Appropriate fallback processing should be performed for invalid configuration values", () => {
    it("should not error even with invalid pageRule settings", async () => {
      // Arrange
      const invalidStorageData = {
        [STORAGE_KEY.USER]: {
          pageRules: [
            {
              urlPattern: null, // Invalid URL pattern
              popupEnabled: "invalid_value", // Invalid enum value
            },
          ],
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(invalidStorageData as any)

      // Act & Assert
      const { initSentry } = await import("@/lib/sentry")
      await expect(initSentry()).resolves.not.toThrow()
    })

    it("should use default values when configuration data is null", async () => {
      // Arrange
      mockChromeStorageSync.get.mockResolvedValue({
        [STORAGE_KEY.USER]: null,
      } as any)

      // Act & Assert
      const { initSentry } = await import("@/lib/sentry")
      await expect(initSentry()).resolves.not.toThrow()
    })

    it("should use default values when configuration data is incomplete", () => {
      // Arrange
      const incompleteStorageData = {
        [STORAGE_KEY.USER]: {
          // Missing pageRules property
          commands: [],
        },
      }
      mockChromeStorageSync.get.mockResolvedValue(incompleteStorageData as any)

      // Mock function to provide default values
      const getDefaultPageRules = () => []
      const normalizeUserSettings = (userSettings: any) => ({
        pageRules: userSettings?.pageRules || getDefaultPageRules(),
        commands: userSettings?.commands || [],
        shortcuts: userSettings?.shortcuts || {},
      })

      // Act
      const normalized = normalizeUserSettings(
        incompleteStorageData[STORAGE_KEY.USER],
      )

      // Assert
      expect(normalized.pageRules).toEqual([])
      expect(Array.isArray(normalized.pageRules)).toBe(true)
    })

    it("should not throw when a storage error occurs", async () => {
      // Arrange
      mockChromeStorageSync.get.mockRejectedValue(new Error("Storage error"))

      // Act & Assert
      const { initSentry } = await import("@/lib/sentry")
      await expect(initSentry()).resolves.not.toThrow()
    })
  })
})

describe("Sentry beforeSend filter tests", () => {
  it("ST-BF-01: should return null for errors with 'Extension context invalidated' in value", () => {
    const event = {
      exception: {
        values: [
          {
            value: "Extension context invalidated",
            type: "Error",
          },
        ],
      },
    } as any

    const result = TestUtils.customBeforeSend(event)

    expect(result).toBeNull()
  })

  it("ST-BF-02: should return null for errors with 'Extension context invalidated' in type", () => {
    const event = {
      exception: {
        values: [
          {
            value: "Some message",
            type: "Extension context invalidated",
          },
        ],
      },
    } as any

    const result = TestUtils.customBeforeSend(event)

    expect(result).toBeNull()
  })

  it("ST-BF-03: should return the event for unrelated errors", () => {
    const event = {
      exception: {
        values: [
          {
            value: "TypeError: Cannot read property",
            type: "TypeError",
          },
        ],
      },
    } as any

    const result = TestUtils.customBeforeSend(event)

    expect(result).toBe(event)
  })

  it("ST-BF-04: should return the event when exception values are absent", () => {
    const event = { message: "some message" } as any

    const result = TestUtils.customBeforeSend(event)

    expect(result).toBe(event)
  })
})
