import { beforeEach, describe, it, expect, vi } from "vitest"
import type {
  MultiTabPageActionStatus,
  PageActionStatus,
  PageActionStep,
} from "@/types"
import { PAGE_ACTION_EXEC_STATE as EXEC_STATE } from "@/const"
import {
  PAGE_ACTION_TIMEOUT as TIMEOUT,
  PAGE_ACTION_RENDER_WAIT_MAX as RENDER_WAIT_MAX,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
  SelectorType,
} from "@/const"
import type { PageAction } from "@/services/pageAction"

// Mock dependencies
vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn(),
    set: vi.fn(),
    update: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  },
  SESSION_STORAGE_KEY: {
    PA_RUNNING: "pa_running",
  },
}))

// Mock console methods
const mockConsole = {
  debug: vi.spyOn(console, "debug").mockImplementation(() => {}),
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
  error: vi.spyOn(console, "error").mockImplementation(() => {}),
}

// Import modules after mocking
import { RunningStatus, getStepTimeout, getStepReplyTimeout } from "../status"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"

// Get reference to mocked Storage
const mockStorage = Storage as any

describe("RunningStatus", () => {
  // Test data
  const mockTabId = 123
  const mockSteps: PageActionStep[] = [
    {
      id: "step1",
      delayMs: 0,
      skipRenderWait: false,
      param: {
        type: "click" as any,
        label: "Button 1",
      },
    },
    {
      id: "step2",
      delayMs: 0,
      skipRenderWait: false,
      param: {
        type: "input" as any,
        label: "Text Field",
      },
    },
  ]

  const mockPageActionStatus: PageActionStatus = {
    tabId: mockTabId,
    stepId: "step1",
    results: [
      {
        stepId: "step1",
        type: "click" as any,
        label: "Button 1",
        status: EXEC_STATE.Queue,
        duration: TIMEOUT,
      },
      {
        stepId: "step2",
        type: "input" as any,
        label: "Text Field",
        status: EXEC_STATE.Queue,
        duration: TIMEOUT,
      },
    ],
  }

  const mockMultiStatus: MultiTabPageActionStatus = {
    [mockTabId]: mockPageActionStatus,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockConsole.debug.mockClear()
    mockConsole.warn.mockClear()
    mockConsole.error.mockClear()
  })

  describe("initTab", () => {
    it("MT-01: Should initialize tab status with valid steps", async () => {
      mockStorage.get.mockResolvedValue(null)
      mockStorage.set.mockResolvedValue(undefined)

      await RunningStatus.initTab(mockTabId, mockSteps)

      expect(mockStorage.get).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
      )
      expect(mockStorage.set).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        expect.objectContaining({
          [mockTabId]: expect.objectContaining({
            tabId: mockTabId,
            stepId: "step1",
            results: expect.arrayContaining([
              expect.objectContaining({
                stepId: "step1",
                type: "click" as any,
                label: "Button 1",
                status: EXEC_STATE.Queue,
                duration: TIMEOUT,
              }),
              expect.objectContaining({
                stepId: "step2",
                type: "input" as any,
                label: "Text Field",
                status: EXEC_STATE.Queue,
                duration: TIMEOUT,
              }),
            ]),
          }),
        }),
      )
    })

    it("MT-02: Should add new tab to existing multi-status", async () => {
      const existingTabId = 456
      const existingMultiStatus = {
        [existingTabId]: { ...mockPageActionStatus, tabId: existingTabId },
      }
      mockStorage.get.mockResolvedValue(existingMultiStatus)
      mockStorage.set.mockResolvedValue(undefined)

      await RunningStatus.initTab(mockTabId, mockSteps)

      expect(mockStorage.set).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        expect.objectContaining({
          [existingTabId]: expect.objectContaining({ tabId: existingTabId }),
          [mockTabId]: expect.objectContaining({ tabId: mockTabId }),
        }),
      )
    })

    it("MT-03: Should throw error when steps array is empty", async () => {
      await expect(RunningStatus.initTab(mockTabId, [])).rejects.toThrow(
        "Steps array cannot be empty",
      )
    })

    it("MT-04: Should handle null multi-status from storage", async () => {
      mockStorage.get.mockResolvedValue(null)
      mockStorage.set.mockResolvedValue(undefined)

      await RunningStatus.initTab(mockTabId, mockSteps)

      expect(mockStorage.set).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        expect.objectContaining({
          [mockTabId]: expect.any(Object),
        }),
      )
    })
  })

  describe("updateTab", () => {
    it("MT-05: Should update step status successfully", async () => {
      // const updatedStatus = { ...mockMultiStatus }
      mockStorage.update.mockImplementation(
        (_: string, updateFn: (data: any) => any) => {
          const result = updateFn(mockMultiStatus)
          return Promise.resolve(result)
        },
      )

      await RunningStatus.updateTab(
        mockTabId,
        "step1",
        EXEC_STATE.Done,
        "Test message",
        500,
      )

      expect(mockStorage.update).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        expect.any(Function),
      )
    })

    it("MT-06: Should handle missing tab gracefully", async () => {
      mockStorage.update.mockImplementation(
        (_: string, updateFn: (data: any) => any) => {
          const result = updateFn({})
          return Promise.resolve(result)
        },
      )

      await RunningStatus.updateTab(mockTabId, "step1", EXEC_STATE.Done)

      expect(mockConsole.debug).toHaveBeenCalledWith(
        `Tab ${mockTabId} not found in running status`,
      )
    })

    it("MT-07: Should update specific step and preserve others", async () => {
      mockStorage.update.mockImplementation(
        (_: string, updateFn: (data: any) => any) => {
          const result = updateFn(mockMultiStatus)

          // Verify the update function logic
          const currentMultiStatus = mockMultiStatus
          const currentTabStatus = currentMultiStatus[mockTabId]
          const updatedResults = currentTabStatus.results.map((r) =>
            r.stepId === "step1"
              ? {
                  ...r,
                  status: EXEC_STATE.Done,
                  message: "Updated",
                  duration: 600,
                }
              : r,
          )

          const expectedResult = {
            ...currentMultiStatus,
            [mockTabId]: {
              ...currentTabStatus,
              stepId: "step1",
              results: updatedResults,
            },
          }

          expect(result).toEqual(expectedResult)
          return Promise.resolve(result)
        },
      )

      await RunningStatus.updateTab(
        mockTabId,
        "step1",
        EXEC_STATE.Done,
        "Updated",
        600,
      )
    })

    it("MT-08: Should use default duration when not provided", async () => {
      mockStorage.update.mockImplementation(
        (_: string, updateFn: (data: any) => any) => {
          const result = updateFn(mockMultiStatus)
          return Promise.resolve(result)
        },
      )

      await RunningStatus.updateTab(
        mockTabId,
        "step1",
        EXEC_STATE.Done,
        "Test message",
      )

      expect(mockStorage.update).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        expect.any(Function),
      )
    })
  })

  describe("getTab", () => {
    it("MT-09: Should return tab status for existing tab", async () => {
      mockStorage.get.mockResolvedValue(mockMultiStatus)

      const result = await RunningStatus.getTab(mockTabId)

      expect(result).toEqual(mockPageActionStatus)
      expect(mockStorage.get).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
      )
    })

    it("MT-10: Should return null for non-existing tab", async () => {
      mockStorage.get.mockResolvedValue({})

      const result = await RunningStatus.getTab(999)

      expect(result).toBeNull()
    })

    it("MT-11: Should return null when storage is empty", async () => {
      mockStorage.get.mockResolvedValue(null)

      const result = await RunningStatus.getTab(mockTabId)

      expect(result).toBeNull()
    })

    it("MT-12: Should handle storage errors gracefully", async () => {
      const testError = new Error("Storage error")
      mockStorage.get.mockRejectedValue(testError)

      const result = await RunningStatus.getTab(mockTabId)

      expect(result).toBeNull()
      expect(mockConsole.error).toHaveBeenCalledWith(
        "Failed to get tab status:",
        testError,
      )
    })
  })

  describe("getAll", () => {
    it("MT-13: Should return all tab statuses", async () => {
      mockStorage.get.mockResolvedValue(mockMultiStatus)

      const result = await RunningStatus.getAll()

      expect(result).toEqual(mockMultiStatus)
      expect(mockStorage.get).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
      )
    })

    it("MT-14: Should return empty object when storage is empty", async () => {
      mockStorage.get.mockResolvedValue(null)

      const result = await RunningStatus.getAll()

      expect(result).toEqual({})
    })

    it("MT-15: Should handle storage errors gracefully", async () => {
      const testError = new Error("Storage error")
      mockStorage.get.mockRejectedValue(testError)

      const result = await RunningStatus.getAll()

      expect(result).toEqual({})
      expect(mockConsole.error).toHaveBeenCalledWith(
        "Failed to get all tab statuses:",
        testError,
      )
    })
  })

  describe("clearTab", () => {
    it("MT-16: Should clear specific tab status", async () => {
      const multiStatusWithMultipleTabs = {
        [mockTabId]: mockPageActionStatus,
        456: { ...mockPageActionStatus, tabId: 456 },
      }

      mockStorage.update.mockImplementation(
        (_: string, updateFn: (data: any) => any) => {
          const result = updateFn(multiStatusWithMultipleTabs)

          // Verify the update function removes the correct tab
          const { [mockTabId]: removed, ...remaining } =
            multiStatusWithMultipleTabs
          expect(result).toEqual(remaining)

          return Promise.resolve(result)
        },
      )

      await RunningStatus.clearTab(mockTabId)

      expect(mockStorage.update).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        expect.any(Function),
      )
    })

    it("MT-17: Should handle storage errors during clear", async () => {
      const testError = new Error("Storage error")
      mockStorage.update.mockRejectedValue(testError)

      await RunningStatus.clearTab(mockTabId)

      expect(mockConsole.error).toHaveBeenCalledWith(
        "Failed to clear tab status:",
        testError,
      )
    })

    it("MT-18: Should handle clearing non-existing tab", async () => {
      mockStorage.update.mockImplementation(
        (_: string, updateFn: (data: any) => any) => {
          const result = updateFn({})
          expect(result).toEqual({})
          return Promise.resolve(result)
        },
      )

      await RunningStatus.clearTab(999)

      expect(mockStorage.update).toHaveBeenCalled()
    })
  })

  describe("clear", () => {
    it("MT-19: Should clear all tab statuses", async () => {
      mockStorage.set.mockResolvedValue(undefined)

      await RunningStatus.clear()

      expect(mockStorage.set).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        {},
      )
    })
  })

  describe("subscribe", () => {
    it("MT-20: Should add listener and return cleanup function", () => {
      const mockCallback = vi.fn()
      mockStorage.addListener.mockReturnValue(() => {})
      mockStorage.removeListener.mockReturnValue(() => {})

      const unsubscribe = RunningStatus.subscribe(mockCallback)

      expect(mockStorage.addListener).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        mockCallback,
      )
      expect(typeof unsubscribe).toBe("function")

      // Test cleanup function
      unsubscribe()
      expect(mockStorage.removeListener).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_RUNNING,
        mockCallback,
      )
    })
  })
})

// Note: RunningStatus now provides multi-tab support by default
// All functionality is covered by the test suite above

describe("getStepTimeout", () => {
  const clickStep = (
    param: Partial<PageAction.Click> = {},
    delayMs = 0,
  ): PageActionStep => ({
    id: "click",
    delayMs,
    skipRenderWait: false,
    param: {
      type: PAGE_ACTION_EVENT.click,
      label: "Click",
      selector: "button",
      selectorType: SelectorType.css,
      ...param,
    },
  })

  it("GST-01: returns TIMEOUT plus delay for a step without condition", () => {
    expect(getStepTimeout(clickStep({}, 200))).toBe(TIMEOUT + 200)
  })

  it("GST-02: adds the waitUntil condition timeout for a click", () => {
    const step = clickStep({
      condition: {
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
        selector: "button",
        selectorType: SelectorType.css,
        timeout: 30_000,
      },
    })
    expect(getStepTimeout(step)).toBe(TIMEOUT + 30_000)
  })

  it("GST-03: falls back to TIMEOUT when the condition has no timeout", () => {
    const step = clickStep({
      condition: {
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
        selector: "button",
        selectorType: SelectorType.css,
      },
    })
    expect(getStepTimeout(step)).toBe(TIMEOUT * 2)
  })

  it("GST-04: ignores a skip condition", () => {
    const step = clickStep({
      condition: {
        actionType: PAGE_ACTION_CONDITION_ACTION.skip,
        conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
        selector: "textarea",
        selectorType: SelectorType.css,
        timeout: 30_000,
      },
    })
    expect(getStepTimeout(step)).toBe(TIMEOUT)
  })
})

describe("getStepTimeout (skip wait and waitClickableMs)", () => {
  it("GST-05: adds the skip condition's waitMs and waitClickableMs", () => {
    const step = {
      id: "click",
      delayMs: 0,
      skipRenderWait: false,
      param: {
        type: PAGE_ACTION_EVENT.click,
        label: "Submit (fallback)",
        selector: "button",
        selectorType: SelectorType.css,
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.skip,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: "textarea",
          selectorType: SelectorType.css,
          waitMs: 1000,
        },
        waitClickableMs: 10_000,
      },
    } as PageActionStep
    expect(getStepTimeout(step)).toBe(TIMEOUT + 1000 + 10_000)
  })

  it("GST-06: with waitWhen, adds the skip condition's timeout as well", () => {
    const step = {
      id: "click",
      delayMs: 0,
      skipRenderWait: false,
      param: {
        type: PAGE_ACTION_EVENT.click,
        label: "Submit (fallback)",
        selector: "button",
        selectorType: SelectorType.css,
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.skip,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: "textarea",
          selectorType: SelectorType.css,
          waitMs: 1000,
          waitWhen: "button.login",
        },
        waitClickableMs: 10_000,
      },
    } as PageActionStep
    expect(getStepTimeout(step)).toBe(TIMEOUT + TIMEOUT + 1000 + 10_000)
  })
})

describe("getStepReplyTimeout", () => {
  const step = (param: Record<string, unknown>, delayMs = 0): PageActionStep =>
    ({
      id: "step",
      delayMs,
      skipRenderWait: false,
      param: {
        label: "Step",
        selector: "#a",
        selectorType: SelectorType.css,
        ...param,
      },
    }) as PageActionStep

  it("GSR-01: adds the DOM-settle wait limit to a click's step timeout", () => {
    const click = step({ type: PAGE_ACTION_EVENT.click }, 200)
    expect(getStepReplyTimeout(click)).toBe(
      getStepTimeout(click) + RENDER_WAIT_MAX,
    )
  })

  it("GSR-02: also allows time for typing an input", () => {
    const input = step({ type: PAGE_ACTION_EVENT.input, value: "hello" })
    expect(getStepReplyTimeout(input)).toBe(
      getStepTimeout(input) + RENDER_WAIT_MAX + TIMEOUT,
    )
  })

  it("GSR-03: also allows time for pasting a file", () => {
    const paste = step({ type: PAGE_ACTION_EVENT.filePaste, value: "" })
    expect(getStepReplyTimeout(paste)).toBe(
      getStepTimeout(paste) + RENDER_WAIT_MAX + TIMEOUT,
    )
  })
})
