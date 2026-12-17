import { beforeEach, afterEach, describe, it, expect, vi } from "vitest"

// Mock Chrome API
const mockChromeStorageSync = {
  get: vi.fn(),
  set: vi.fn().mockResolvedValue(undefined),
}

const mockChromeStorageLocal = {
  get: vi.fn(),
  set: vi.fn(),
}

const mockChromeStorageSession = {
  get: vi.fn(),
  set: vi.fn(),
}

const mockChromeStorageOnChanged = {
  addListener: vi.fn(),
}

const mockChromeRuntime = {
  lastError: undefined as chrome.runtime.LastError | undefined,
}

// Mock Chrome API
vi.stubGlobal("chrome", {
  storage: {
    sync: mockChromeStorageSync,
    local: mockChromeStorageLocal,
    session: mockChromeStorageSession,
    onChanged: mockChromeStorageOnChanged,
  },
  runtime: mockChromeRuntime,
})

// Import module after mocking
import {
  debouncedSyncSet,
  BaseStorage,
  SESSION_ACCESS_RETRY_DELAYS_MS,
} from "../index"
import { LOCAL_STORAGE_KEY, SESSION_STORAGE_KEY, STORAGE_KEY } from "../const"

describe("debouncedSyncSet", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mockChromeRuntime.lastError = undefined
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe("Basic debounce behavior", () => {
    it("DS-01: Normal operation with single call", async () => {
      const testData = { key1: "value1" }
      const promise = debouncedSyncSet(testData)

      // Advance timer to execute processing
      vi.advanceTimersByTime(10)
      await promise

      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(1)
      expect(mockChromeStorageSync.set).toHaveBeenCalledWith(testData)
    })

    it("DS-02: Debounce with multiple consecutive calls", async () => {
      const promise1 = debouncedSyncSet({ key1: "value1" })
      const promise2 = debouncedSyncSet({ key2: "value2" })
      const promise3 = debouncedSyncSet({ key3: "value3" })

      // Advance timer to execute processing
      vi.advanceTimersByTime(10)
      await Promise.all([promise1, promise2, promise3])

      // Verify it's called only once
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(1)
      expect(mockChromeStorageSync.set).toHaveBeenCalledWith({
        key1: "value1",
        key2: "value2",
        key3: "value3",
      })
    })

    it("DS-03: Data merge operation", async () => {
      // Merge different keys
      const promise1 = debouncedSyncSet({ key1: "value1" })
      const promise2 = debouncedSyncSet({ key2: "value2" })

      // Overwrite same key
      const promise3 = debouncedSyncSet({ key1: "updated_value1" })

      vi.advanceTimersByTime(10)
      await Promise.all([promise1, promise2, promise3])

      expect(mockChromeStorageSync.set).toHaveBeenCalledWith({
        key1: "updated_value1",
        key2: "value2",
      })
    })
  })

  describe("Promise resolution and error handling", () => {
    it("DS-04: Resolve all Promises on success", async () => {
      const promise1 = debouncedSyncSet({ key1: "value1" })
      const promise2 = debouncedSyncSet({ key2: "value2" })
      const promise3 = debouncedSyncSet({ key3: "value3" })

      vi.advanceTimersByTime(10)

      // Verify all Promises are resolved
      await expect(
        Promise.all([promise1, promise2, promise3]),
      ).resolves.toEqual([undefined, undefined, undefined])
    })

    it("DS-05: Error handling", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
      const error = new Error("Storage error")
      mockChromeStorageSync.set.mockRejectedValueOnce(error)

      const promise = debouncedSyncSet({ key1: "value1" })
      vi.advanceTimersByTime(10)

      // Promise should resolve even when error occurs
      await expect(promise).resolves.toBeUndefined()

      // Verify error is logged to console
      expect(consoleSpy).toHaveBeenCalledWith(error)

      consoleSpy.mockRestore()
    })

    it("DS-13: Keep writing after a failed write", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
      mockChromeStorageSync.set.mockRejectedValueOnce(
        new Error("Storage error"),
      )

      const promise1 = debouncedSyncSet({ key1: "value1" })
      vi.advanceTimersByTime(10)
      await promise1

      const promise2 = debouncedSyncSet({ key2: "value2" })
      vi.advanceTimersByTime(10)
      await promise2

      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(2)
      expect(mockChromeStorageSync.set).toHaveBeenNthCalledWith(2, {
        key2: "value2",
      })

      consoleSpy.mockRestore()
    })
  })

  describe("Concurrent processing and state management", () => {
    it("DS-06: Handle concurrent calls", async () => {
      // Execute multiple calls concurrently
      const promise1 = debouncedSyncSet({ key1: "value1" })
      const promise2 = debouncedSyncSet({ key2: "value2" })
      const promise3 = debouncedSyncSet({ key3: "value3" })

      vi.advanceTimersByTime(10)

      const promises = await Promise.all([promise1, promise2, promise3])

      // Verify all Promises resolve successfully
      expect(promises).toEqual([undefined, undefined, undefined])
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(1)
      expect(mockChromeStorageSync.set).toHaveBeenCalledWith({
        key1: "value1",
        key2: "value2",
        key3: "value3",
      })
    })

    it("DS-07: Internal state cleanup", async () => {
      const promise = debouncedSyncSet({ key1: "value1" })

      vi.advanceTimersByTime(10)
      await promise

      // Verify new calls work correctly (internal state is cleared)
      const promise2 = debouncedSyncSet({ key2: "value2" })
      vi.advanceTimersByTime(10)
      await promise2

      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(2)
      expect(mockChromeStorageSync.set).toHaveBeenNthCalledWith(2, {
        key2: "value2",
      })
    })
  })

  describe("Edge cases", () => {
    it("DS-08: Handle empty object", async () => {
      const promise = debouncedSyncSet({})

      vi.advanceTimersByTime(10)
      await promise

      expect(mockChromeStorageSync.set).toHaveBeenCalledWith({})
    })

    it("DS-09: Additional calls during timeout", async () => {
      const promise1 = debouncedSyncSet({ key1: "value1" })

      // Additional call after 5ms (before timeout completion)
      vi.advanceTimersByTime(5)
      const promise2 = debouncedSyncSet({ key2: "value2" })

      // Advance another 10ms to complete processing
      vi.advanceTimersByTime(10)
      await Promise.all([promise1, promise2])

      // Verify called only once and both data are merged
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(1)
      expect(mockChromeStorageSync.set).toHaveBeenCalledWith({
        key1: "value1",
        key2: "value2",
      })
    })
  })

  describe("Calls during an in-flight write", () => {
    // Make sync.set stay pending until the test completes it manually.
    const deferSyncSet = () => {
      const callbacks: (() => void)[] = []
      mockChromeStorageSync.set.mockImplementation(
        () => new Promise<void>((resolve) => callbacks.push(resolve)),
      )
      return callbacks
    }

    afterEach(() => {
      mockChromeStorageSync.set.mockResolvedValue(undefined)
    })

    it("DS-10: Keep data added during a write for the next write", async () => {
      const callbacks = deferSyncSet()

      const promise1 = debouncedSyncSet({ key1: "value1" })
      await vi.advanceTimersByTimeAsync(10)
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(1)

      // Add data while the first write is in flight
      const promise2 = debouncedSyncSet({ key2: "value2" })
      callbacks[0]()
      await promise1

      await vi.advanceTimersByTimeAsync(10)
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(2)
      expect(mockChromeStorageSync.set).toHaveBeenNthCalledWith(2, {
        key2: "value2",
      })

      callbacks[1]()
      await promise2
    })

    it("DS-11: Do not resolve a call until its own data is written", async () => {
      const callbacks = deferSyncSet()

      const promise1 = debouncedSyncSet({ key1: "value1" })
      await vi.advanceTimersByTimeAsync(10)

      let resolved2 = false
      const promise2 = debouncedSyncSet({ key2: "value2" }).then(() => {
        resolved2 = true
      })

      // Completing the first write must not resolve the second call
      callbacks[0]()
      await promise1
      await vi.advanceTimersByTimeAsync(0)
      expect(resolved2).toBe(false)

      await vi.advanceTimersByTimeAsync(10)
      callbacks[1]()
      await promise2
      expect(resolved2).toBe(true)
    })

    it("DS-12: Start the next write only after the previous one completes", async () => {
      const callbacks = deferSyncSet()

      const promise1 = debouncedSyncSet({ key1: "value1" })
      await vi.advanceTimersByTimeAsync(10)

      // The next batch's timer fires while the first write is still in flight
      const promise2 = debouncedSyncSet({ key1: "value2" })
      await vi.advanceTimersByTimeAsync(10)
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(1)

      callbacks[0]()
      await promise1
      await vi.advanceTimersByTimeAsync(0)
      expect(mockChromeStorageSync.set).toHaveBeenCalledTimes(2)
      expect(mockChromeStorageSync.set).toHaveBeenNthCalledWith(2, {
        key1: "value2",
      })

      callbacks[1]()
      await promise2
    })
  })
})

describe("BaseStorage.get", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    // Restore even when a test fails half way.
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("BS-GET-01: returns default value when Extension context invalidated error occurs", async () => {
    const consoleSpy = vi.spyOn(console, "debug").mockImplementation(() => {})
    mockChromeStorageLocal.get.mockRejectedValue(
      new Error("Extension context invalidated"),
    )

    const result = await BaseStorage.get(LOCAL_STORAGE_KEY.CLIENT_ID)

    expect(result).toBe("") // default value for CLIENT_ID
    expect(consoleSpy).toHaveBeenCalledWith(
      "Extension context invalidated, ignoring storage get",
    )
    consoleSpy.mockRestore()
  })

  it("BS-GET-02: re-throws when error is not Extension context invalidated", async () => {
    const storageError = new Error("Quota exceeded")
    mockChromeStorageLocal.get.mockRejectedValue(storageError)

    await expect(BaseStorage.get(LOCAL_STORAGE_KEY.CLIENT_ID)).rejects.toThrow(
      "Quota exceeded",
    )
  })
  it("BS-GET-03: retries until the session storage becomes accessible", async () => {
    vi.useFakeTimers()
    vi.spyOn(console, "debug").mockImplementation(() => {})
    mockChromeStorageSession.get
      .mockRejectedValueOnce(
        new Error("Access to storage is not allowed from this context."),
      )
      .mockResolvedValueOnce({
        [SESSION_STORAGE_KEY.PA_RECORDING]: ["saved"],
      })

    const promise = BaseStorage.get(SESSION_STORAGE_KEY.PA_RECORDING)
    await vi.runAllTimersAsync()

    // The saved value, not the default one, so a following write back
    // does not overwrite it.
    expect(await promise).toEqual(["saved"])
    expect(mockChromeStorageSession.get).toHaveBeenCalledTimes(2)
  })

  it("BS-GET-04: throws when the session storage stays inaccessible", async () => {
    vi.useFakeTimers()
    vi.spyOn(console, "debug").mockImplementation(() => {})
    mockChromeStorageSession.get.mockRejectedValue(
      new Error("Access to storage is not allowed from this context."),
    )

    const promise = BaseStorage.get(SESSION_STORAGE_KEY.PA_RECORDING)
    const assertion = expect(promise).rejects.toThrow("Access to storage")
    await vi.runAllTimersAsync()
    await assertion
    expect(mockChromeStorageSession.get).toHaveBeenCalledTimes(
      SESSION_ACCESS_RETRY_DELAYS_MS.length + 1,
    )
  })

  it("BS-GET-05: does not retry other areas", async () => {
    mockChromeStorageLocal.get.mockRejectedValue(
      new Error("Access to storage is not allowed from this context."),
    )

    await expect(BaseStorage.get(LOCAL_STORAGE_KEY.CLIENT_ID)).rejects.toThrow(
      "Access to storage",
    )
    expect(mockChromeStorageLocal.get).toHaveBeenCalledTimes(1)
  })
})

describe("BaseStorage.has", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("BS-HAS-01: returns true when a value is saved for the key", async () => {
    mockChromeStorageSync.get.mockResolvedValue({
      [STORAGE_KEY.USER]: { settingVersion: "1.0.0" },
    })

    expect(await BaseStorage.has(STORAGE_KEY.USER)).toBe(true)
    expect(mockChromeStorageSync.get).toHaveBeenCalledWith(
      `${STORAGE_KEY.USER}`,
    )
  })

  it("BS-HAS-02: returns false without falling back to the default value", async () => {
    mockChromeStorageSync.get.mockResolvedValue({})

    expect(await BaseStorage.has(STORAGE_KEY.USER)).toBe(false)
  })
})

describe("BaseStorage.set", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("BS-SET-01: returns false when Extension context invalidated error occurs", async () => {
    const consoleSpy = vi.spyOn(console, "debug").mockImplementation(() => {})
    mockChromeStorageLocal.set.mockRejectedValue(
      new Error("Extension context invalidated"),
    )

    const result = await BaseStorage.set(LOCAL_STORAGE_KEY.CLIENT_ID, "value")

    expect(result).toBe(false)
    expect(consoleSpy).toHaveBeenCalledWith(
      "Extension context invalidated, ignoring storage set",
    )
    consoleSpy.mockRestore()
  })

  it("BS-SET-02: re-throws when error is not Extension context invalidated", async () => {
    const storageError = new Error("Quota exceeded")
    mockChromeStorageLocal.set.mockRejectedValue(storageError)

    await expect(
      BaseStorage.set(LOCAL_STORAGE_KEY.CLIENT_ID, "value"),
    ).rejects.toThrow("Quota exceeded")
  })
  it("BS-SET-03: retries until the session storage becomes accessible", async () => {
    vi.useFakeTimers()
    vi.spyOn(console, "debug").mockImplementation(() => {})
    mockChromeStorageSession.set
      .mockRejectedValueOnce(
        new Error("Access to storage is not allowed from this context."),
      )
      .mockResolvedValueOnce(undefined)

    const promise = BaseStorage.set(SESSION_STORAGE_KEY.PA_RECORDING, [])
    await vi.runAllTimersAsync()

    expect(await promise).toBe(true)
    expect(mockChromeStorageSession.set).toHaveBeenCalledTimes(2)
  })
})
