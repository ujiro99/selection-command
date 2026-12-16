import { beforeEach, afterEach, describe, it, expect, vi } from "vitest"
import { pastedFile } from "@/test/pasteEvent"
import {
  SelectorType,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
} from "@/const"

// Mock dependencies
vi.mock("@/services/dom", async () => {
  const actual = await vi.importActual<
    typeof import("@/services/dom/inputUtils")
  >("@/services/dom/inputUtils")
  return {
    getElementByXPath: vi.fn(),
    isValidXPath: vi.fn(),
    inputContentEditable: vi.fn(),
    clearInput: vi.fn(),
    clearLeftoverInput: vi.fn(),
    isNonTextInput: actual.isNonTextInput,
    // Keep the real setter so that the value assignment is observable.
    setTextControlValue: actual.setTextControlValue,
    isTextControl: actual.isTextControl,
    setChosenValue: actual.setChosenValue,
  }
})

vi.mock("@/lib/utils", () => ({
  safeInterpolate: vi.fn(),
  isMac: vi.fn(),
  isEmpty: vi.fn(),
}))

vi.mock("@/services/pageAction", () => ({
  INSERT: {
    SELECTED_TEXT: "selectedText",
    URL: "url",
    CLIPBOARD: "clipboard",
    LANG: "lang",
    PAGE_HTML: "pageHtml",
    SELECTION_HTML: "selectionHtml",
    PROMPT: "prompt",
  },
  InsertSymbol: {
    selectedText: "{{selectedText}}",
    url: "{{url}}",
    clipboard: "{{clipboard}}",
    lang: "{{lang}}",
    pageHtml: "{{pageHtml}}",
    selectionHtml: "{{selectionHtml}}",
    prompt: "{{prompt}}",
  },
}))

vi.mock("@/services/i18n", () => ({
  getUILanguage: vi.fn(() => "en"),
}))

vi.mock("@/const", async () => {
  const actual = await vi.importActual("@/const")
  return {
    ...actual,
    PAGE_ACTION_TIMEOUT: 1000, // Reduce timeout for faster tests
  }
})

// Import modules after mocking
import { clearInput, clearLeftoverInput } from "@/services/dom"
import { BackgroundTabPageActionDispatcher } from "../backgroundTabDispatcher"
import {
  getElementByXPath,
  isValidXPath,
  inputContentEditable,
} from "@/services/dom"
import { safeInterpolate, isMac, isEmpty } from "@/lib/utils"
import { getUILanguage } from "@/services/i18n"

// Get references to mocked functions
const mockGetElementByXPath = getElementByXPath as any
const mockIsValidXPath = isValidXPath as any
const mockInputContentEditable = inputContentEditable as any
const mockSafeInterpolate = safeInterpolate as any
const mockIsMac = isMac as any
const mockIsEmpty = isEmpty as any
const mockGetUILanguage = getUILanguage as any

// Mock console methods
const mockConsole = {
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
}

// beforeEach replaces global.document with a plain mock, so capture the real
// createElement now to build fresh elements inside tests (e.g. for the
// clickable-condition tests, which need a real, mutable button per test).
const realCreateElement = document.createElement.bind(document)

// jsdom doesn't perform layout, so getBoundingClientRect always reports zero
// size; stub it to simulate a rendered, sized element.
function stubSize(element: HTMLElement, width = 10, height = 10) {
  element.getBoundingClientRect = vi.fn(() => ({ width, height }) as DOMRect)
}

// Mock DOM elements
const mockElements = {
  select: (() => {
    const select = document.createElement("select")
    for (const v of ["claude", "gpt"]) {
      const option = document.createElement("option")
      option.value = v
      select.appendChild(option)
    }
    return select
  })(),
  date: (() => {
    const date = document.createElement("input")
    date.type = "date"
    return date
  })(),
  input: (() => {
    const input = document.createElement("input") as HTMLInputElement
    input.value = ""
    input.dispatchEvent = vi.fn()
    Object.defineProperty(input, "selectionStart", {
      writable: true,
      value: 0,
    })
    Object.defineProperty(input, "selectionEnd", {
      writable: true,
      value: 0,
    })
    return input
  })(),
  textarea: (() => {
    const textarea = document.createElement("textarea") as HTMLTextAreaElement
    textarea.value = ""
    textarea.dispatchEvent = vi.fn()
    Object.defineProperty(textarea, "selectionStart", {
      writable: true,
      value: 0,
    })
    Object.defineProperty(textarea, "selectionEnd", {
      writable: true,
      value: 0,
    })
    return textarea
  })(),
  div: (() => {
    const div = document.createElement("div")
    div.dispatchEvent = vi.fn()
    return div
  })(),
  contentEditableDiv: (() => {
    const div = document.createElement("div")
    div.contentEditable = "true"
    Object.defineProperty(div, "isContentEditable", {
      value: true,
      writable: true,
    })
    div.innerText = ""
    div.dispatchEvent = vi.fn()
    return div
  })(),
  filePasteTarget: (() => {
    const div = document.createElement("div")
    div.dispatchEvent = vi.fn()
    div.focus = vi.fn()
    return div
  })(),
}

// Mock global objects
const mockDocument = {
  querySelector: vi.fn(),
  // Follows querySelector by default, so a test only has to mock that one.
  querySelectorAll: vi.fn((selector: string): Element[] => {
    const el = mockDocument.querySelector(selector)
    return el ? [el] : []
  }),
  createRange: vi.fn(() => ({
    selectNodeContents: vi.fn(),
    collapse: vi.fn(),
  })),
}

const mockWindow = {
  scrollTo: vi.fn(),
  getSelection: vi.fn(() => ({
    removeAllRanges: vi.fn(),
    addRange: vi.fn(),
  })),
}

describe("backgroundTabDispatcher", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.clearAllMocks()
    mockConsole.warn.mockClear()

    // Reset mock implementations
    mockGetElementByXPath.mockReturnValue(null)
    mockIsValidXPath.mockReturnValue(true)
    mockSafeInterpolate.mockImplementation((str: string) => str)
    mockIsMac.mockReturnValue(false)
    mockIsEmpty.mockImplementation((str: string) => !str || str.length === 0)
    mockGetUILanguage.mockReturnValue("en")

    // Setup global mocks
    global.document = mockDocument as any
    global.window = mockWindow as any
    mockDocument.querySelector.mockReturnValue(null)

    // Reset element mocks
    mockElements.input.value = ""
    mockElements.textarea.value = ""
    mockElements.contentEditableDiv.innerText = ""
    mockElements.input.dispatchEvent = vi.fn()
    mockElements.textarea.dispatchEvent = vi.fn()
    mockElements.div.dispatchEvent = vi.fn()
    mockElements.contentEditableDiv.dispatchEvent = vi.fn()
    // Returns false: the editor takes (cancels) the paste.
    mockElements.filePasteTarget.dispatchEvent = vi.fn(() => false)
    mockElements.filePasteTarget.focus = vi.fn()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe("waitForElementInBackgroundTab", () => {
    // We need to access the private function for testing
    // Since it's not exported, we'll test it through the public methods
    // But first let's create a helper to test the waiting logic

    it("WEB-01: Should find element with CSS selector immediately", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test-button",
        selectorType: SelectorType.css,
        label: "Test Button",
      }

      const result = await BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )

      expect(result).toEqual([true])
      expect(mockDocument.querySelector).toHaveBeenCalledWith(".test-button")
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(1)
    })

    it("WEB-02: Should find element with XPath selector immediately", async () => {
      const mockElement = mockElements.div
      mockGetElementByXPath.mockReturnValue(mockElement)
      mockIsValidXPath.mockReturnValue(true)

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: "//button[@class='test']",
        selectorType: SelectorType.xpath,
        label: "Test Button",
      }

      const result = await BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )

      expect(result).toEqual([true])
      expect(mockIsValidXPath).toHaveBeenCalledWith("//button[@class='test']")
      expect(mockGetElementByXPath).toHaveBeenCalledWith(
        "//button[@class='test']",
      )
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(1)
    })

    it("WEB-03: Should find element after multiple polling attempts", async () => {
      const mockElement = mockElements.div
      let callCount = 0
      mockDocument.querySelector.mockImplementation(() => {
        callCount++
        return callCount >= 3 ? mockElement : null
      })

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".delayed-button",
        selectorType: SelectorType.css,
        label: "Delayed Button",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )

      // Advance time to trigger polling
      vi.advanceTimersByTime(300) // 3 polls * 100ms interval

      const result = await resultPromise

      expect(result).toEqual([true])
      expect(mockDocument.querySelector).toHaveBeenCalledTimes(3)
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(1)
    })

    it("WEB-04: Should timeout when element is not found within timeout period", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".nonexistent-button",
        selectorType: SelectorType.css,
        label: "Nonexistent Button",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )

      // Advance time beyond default timeout (PAGE_ACTION_TIMEOUT)
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Nonexistent Button"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .nonexistent-button",
      )
    })

    it("WEB-05: Should reject immediately for invalid XPath instead of polling until timeout", async () => {
      mockIsValidXPath.mockReturnValue(false)

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: "invalid-xpath",
        selectorType: SelectorType.xpath,
        label: "Invalid XPath",
      }

      await expect(
        BackgroundTabPageActionDispatcher.click(clickParam as any),
      ).rejects.toThrow("Invalid XPath: invalid-xpath")
      expect(mockIsValidXPath).toHaveBeenCalledWith("invalid-xpath")
      expect(mockGetElementByXPath).not.toHaveBeenCalled()
    })

    it("WEB-06: Should handle empty selector string", async () => {
      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: "",
        selectorType: SelectorType.css,
        label: "Empty Selector",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Empty Selector"])
    })

    it("WEB-07: Should respect polling interval of 100ms", async () => {
      let callCount = 0
      const mockElement = mockElements.div
      mockDocument.querySelector.mockImplementation(() => {
        callCount++
        if (callCount <= 2) return null // Not found on immediate check and first poll
        return mockElement // Found on second poll
      })

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )

      // Immediate check happens first (callCount = 1)
      expect(callCount).toBe(1)

      vi.advanceTimersByTime(100) // First poll (callCount = 2)
      expect(callCount).toBe(2)

      vi.advanceTimersByTime(100) // Second poll - element found (callCount = 3)
      const result = await resultPromise
      expect(callCount).toBe(3)
      expect(result).toEqual([true])
    })

    it("WEB-08: Should clear interval when element is found", async () => {
      const mockElement = mockElements.div
      const clearIntervalSpy = vi.spyOn(global, "clearInterval")
      let callCount = 0

      // Element found after first poll (not on immediate check)
      mockDocument.querySelector.mockImplementation(() => {
        callCount++
        if (callCount === 1) return null // Not found on immediate check
        return mockElement // Found on first poll
      })

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".found-on-poll",
        selectorType: SelectorType.css,
        label: "Found Button",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )

      // Immediate check (no element)
      expect(callCount).toBe(1)

      // First poll - element found, interval should be cleared
      vi.advanceTimersByTime(100)
      const result = await resultPromise

      expect(callCount).toBe(2)
      expect(clearIntervalSpy).toHaveBeenCalled()
      expect(result).toEqual([true])

      clearIntervalSpy.mockRestore()
    })

    it("WEB-09: Should return 'Element not found' instead of throwing for an invalid CSS selector", async () => {
      // The native querySelector throws a SyntaxError for an invalid
      // selector; simulate that here. Regression test for Sentry
      // SELECTION-COMMAND-5C: the immediate check in
      // waitForElementInBackgroundTab used to let the error escape as an
      // unhandled exception.
      mockDocument.querySelector.mockImplementation(() => {
        throw new SyntaxError(
          "'div#drag-handle:rt6: > button' is not a valid selector",
        )
      })

      const clickParam = {
        type: PAGE_ACTION_EVENT.click,
        selector: "div#drag-handle:rt6: > button",
        selectorType: SelectorType.css,
        label: "Invalid CSS Button",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        clickParam as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Invalid CSS Button"])
    })
  })

  describe("BackgroundTabPageActionDispatcher.click", () => {
    it("BDC-01: Should execute click with CSS selector successfully", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".click-button",
        selectorType: SelectorType.css,
        label: "Click Button",
      }

      const result = await BackgroundTabPageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockDocument.querySelector).toHaveBeenCalledWith(".click-button")
      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "click",
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      )
    })

    it("BDC-02: Should execute click with XPath selector successfully", async () => {
      const mockElement = mockElements.div
      mockGetElementByXPath.mockReturnValue(mockElement)
      mockIsValidXPath.mockReturnValue(true)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: "//button[@id='click-btn']",
        selectorType: SelectorType.xpath,
        label: "Click Button XPath",
      }

      const result = await BackgroundTabPageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockIsValidXPath).toHaveBeenCalledWith("//button[@id='click-btn']")
      expect(mockGetElementByXPath).toHaveBeenCalledWith(
        "//button[@id='click-btn']",
      )
      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "click",
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      )
    })

    it("BDC-03: Should create MouseEvent with correct properties", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
      }

      await BackgroundTabPageActionDispatcher.click(param as any)

      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "click",
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      )
    })

    it("BDC-04: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found Button",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        param as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found Button"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })

    it("BDC-04b: Should click the match that satisfied the condition, not a hidden first match", async () => {
      const hidden = realCreateElement("button")
      hidden.dispatchEvent = vi.fn()
      const visible = realCreateElement("button")
      visible.dispatchEvent = vi.fn()
      visible.getBoundingClientRect = vi.fn(() => ({
        width: 10,
        height: 10,
      })) as any
      Object.defineProperty(visible, "isConnected", { value: true })
      mockDocument.querySelector.mockReturnValue(hidden)
      mockDocument.querySelectorAll.mockReturnValueOnce([hidden, visible])

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".submit",
        selectorType: SelectorType.css,
        label: "Submit",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
          conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
          selector: ".submit",
          selectorType: SelectorType.css,
        },
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        param as any,
      )
      await vi.advanceTimersByTimeAsync(0)
      const result = await resultPromise

      expect(result).toEqual([true])
      expect(visible.dispatchEvent).toHaveBeenCalled()
      expect(hidden.dispatchEvent).not.toHaveBeenCalled()
    })

    it("BDC-05: Should skip the click when the condition selector's value is empty (actionType=skip)", async () => {
      mockDocument.querySelector.mockImplementation((selector: string) => {
        if (selector === ".input") return mockElements.input
        if (selector === ".submit") return mockElements.div
        return null
      })
      mockElements.input.value = ""

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".submit",
        selectorType: SelectorType.css,
        label: "Submit",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.skip,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: ".input",
          selectorType: SelectorType.css,
        },
      }

      const result = await BackgroundTabPageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockElements.div.dispatchEvent).not.toHaveBeenCalled()
    })

    it("BDC-06: Should proceed with the click when the condition selector's value is not empty (actionType=skip)", async () => {
      mockDocument.querySelector.mockImplementation((selector: string) => {
        if (selector === ".input") return mockElements.input
        if (selector === ".submit") return mockElements.div
        return null
      })
      mockElements.input.value = "unsent prompt"

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".submit",
        selectorType: SelectorType.css,
        label: "Submit",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.skip,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: ".input",
          selectorType: SelectorType.css,
        },
      }

      const result = await BackgroundTabPageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockElements.div.dispatchEvent).toHaveBeenCalledTimes(1)
    })

    it("BDC-07: Should click as soon as the element becomes clickable (condition=waitUntil clickable)", async () => {
      const button = realCreateElement("button")
      button.disabled = true
      stubSize(button)
      button.dispatchEvent = vi.fn()
      mockDocument.querySelector.mockReturnValue(button)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".submit",
        selectorType: SelectorType.css,
        label: "Submit",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
          conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
          selector: ".submit",
          selectorType: SelectorType.css,
        },
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        param as any,
      )

      // First poll tick sees the element still disabled.
      vi.advanceTimersByTime(100)
      expect(button.dispatchEvent).not.toHaveBeenCalled()

      // Element becomes enabled before the next poll tick.
      button.disabled = false
      vi.advanceTimersByTime(100)

      const result = await resultPromise

      expect(result).toEqual([true])
      expect(button.dispatchEvent).toHaveBeenCalledTimes(1)
    })

    it("BDC-08: Should time out with a message describing why the element never became clickable", async () => {
      const button = realCreateElement("button")
      button.disabled = true
      stubSize(button)
      mockDocument.querySelector.mockReturnValue(button)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".submit",
        selectorType: SelectorType.css,
        label: "Submit",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
          conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
          selector: ".submit",
          selectorType: SelectorType.css,
        },
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        param as any,
      )
      vi.advanceTimersByTime(1100)
      const result = await resultPromise

      expect(result).toEqual([
        false,
        "Element not clickable (disabled): Submit",
      ])
    })

    it("BDC-09: Should time out with 'Element not found' when the element never appears (condition=waitUntil clickable)", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".missing",
        selectorType: SelectorType.css,
        label: "Missing",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
          conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
          selector: ".missing",
          selectorType: SelectorType.css,
        },
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        param as any,
      )
      vi.advanceTimersByTime(1100)
      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Missing"])
    })

    it("BDC-10: Should proceed with the click even if a non-clickable condition times out (actionType=waitUntil)", async () => {
      mockDocument.querySelector.mockImplementation((selector: string) => {
        if (selector === ".input") return mockElements.input
        if (selector === ".submit") return mockElements.div
        return null
      })
      mockElements.input.value = "unsent prompt"

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".submit",
        selectorType: SelectorType.css,
        label: "Submit",
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: ".input",
          selectorType: SelectorType.css,
        },
      }

      const resultPromise = BackgroundTabPageActionDispatcher.click(
        param as any,
      )
      vi.advanceTimersByTime(1100)
      const result = await resultPromise

      expect(result).toEqual([true])
      expect(mockElements.div.dispatchEvent).toHaveBeenCalledTimes(1)
    })
  })

  describe("BackgroundTabPageActionDispatcher.doubleClick", () => {
    it("BDD-01: Should execute double click successfully", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".double-click-button",
        selectorType: SelectorType.css,
        label: "Double Click Button",
      }

      const result = await BackgroundTabPageActionDispatcher.doubleClick(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(2)
    })

    it("BDD-02: Should dispatch click then dblclick events in order", async () => {
      const mockElement = mockElements.div
      const dispatchedEvents: string[] = []
      mockElement.dispatchEvent = vi.fn().mockImplementation((event) => {
        dispatchedEvents.push(event.type)
      })
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
      }

      await BackgroundTabPageActionDispatcher.doubleClick(param as any)

      expect(dispatchedEvents).toEqual(["click", "dblclick"])
    })

    it("BDD-03: Should set correct detail properties", async () => {
      const mockElement = mockElements.div
      const eventDetails: number[] = []
      mockElement.dispatchEvent = vi.fn().mockImplementation((event) => {
        eventDetails.push(event.detail)
      })
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
      }

      await BackgroundTabPageActionDispatcher.doubleClick(param as any)

      expect(eventDetails).toEqual([1, 2])
    })

    it("BDD-04: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.doubleClick(
        param as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })
  })

  describe("BackgroundTabPageActionDispatcher.tripleClick", () => {
    it("BDT-01: Should execute triple click successfully", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".triple-click-button",
        selectorType: SelectorType.css,
        label: "Triple Click Button",
      }

      const result = await BackgroundTabPageActionDispatcher.tripleClick(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(3)
    })

    it("BDT-02: Should dispatch three click events in order", async () => {
      const mockElement = mockElements.div
      const dispatchedEvents: string[] = []
      mockElement.dispatchEvent = vi.fn().mockImplementation((event) => {
        dispatchedEvents.push(event.type)
      })
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
      }

      await BackgroundTabPageActionDispatcher.tripleClick(param as any)

      expect(dispatchedEvents).toEqual(["click", "click", "click"])
    })

    it("BDT-03: Should set correct detail properties in sequence", async () => {
      const mockElement = mockElements.div
      const eventDetails: number[] = []
      mockElement.dispatchEvent = vi.fn().mockImplementation((event) => {
        eventDetails.push(event.detail)
      })
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
      }

      await BackgroundTabPageActionDispatcher.tripleClick(param as any)

      expect(eventDetails).toEqual([1, 2, 3])
    })

    it("BDT-04: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.tripleClick(
        param as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })
  })

  describe("BackgroundTabPageActionDispatcher.keyboard", () => {
    it("BDK-01: Should execute basic keyboard event successfully", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        targetSelector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }

      const result = await BackgroundTabPageActionDispatcher.keyboard(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "keydown",
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          bubbles: true,
          cancelable: true,
        }),
      )
    })

    it("BDK-02: Should convert Ctrl to Meta on Mac", async () => {
      mockIsMac.mockReturnValue(true)
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        targetSelector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        key: "c",
        code: "KeyC",
        keyCode: 67,
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }

      const result = await BackgroundTabPageActionDispatcher.keyboard(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          ctrlKey: false,
          metaKey: true,
        }),
      )
    })

    it("BDK-03: Should convert Meta to Ctrl on Windows", async () => {
      mockIsMac.mockReturnValue(false)
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        targetSelector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        key: "c",
        code: "KeyC",
        keyCode: 67,
        ctrlKey: false,
        metaKey: true,
        shiftKey: false,
        altKey: false,
      }

      const result = await BackgroundTabPageActionDispatcher.keyboard(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          ctrlKey: true,
          metaKey: false,
        }),
      )
    })

    it("BDK-04: Should handle keyboard event without modifier keys", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        targetSelector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        key: "a",
        code: "KeyA",
        keyCode: 65,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }

      const result = await BackgroundTabPageActionDispatcher.keyboard(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          key: "a",
          code: "KeyA",
          keyCode: 65,
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
          altKey: false,
        }),
      )
    })

    it("BDK-05: Should verify KeyboardEvent properties are correct", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        targetSelector: ".test",
        selectorType: SelectorType.css,
        label: "Test",
        key: "Tab",
        code: "Tab",
        keyCode: 9,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }

      await BackgroundTabPageActionDispatcher.keyboard(param as any)

      expect(mockElement.dispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "keydown",
          bubbles: true,
          cancelable: true,
        }),
      )
    })

    it("BDK-06: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        targetSelector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found",
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }

      const resultPromise = BackgroundTabPageActionDispatcher.keyboard(
        param as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })
  })

  describe("BackgroundTabPageActionDispatcher.input", () => {
    it("BDI-clear: Should clear an input before typing when clearBefore is set", async () => {
      const mockElement = mockElements.input
      mockElement.value = "restored"
      mockDocument.querySelector.mockReturnValue(mockElement)
      vi.mocked(clearInput).mockImplementation((el: any) => {
        el.value = ""
      })

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "test text",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearInput).toHaveBeenCalledWith(mockElement)
      expect(mockElement.value).toBe("test text")
    })

    it("BDI-clear-empty: Should clear the restored text even when the value is empty", async () => {
      const mockElement = mockElements.input
      mockElement.value = "restored"
      mockDocument.querySelector.mockReturnValue(mockElement)
      vi.mocked(clearInput).mockImplementation((el: any) => {
        el.value = ""
      })

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearInput).toHaveBeenCalledWith(mockElement)
      expect(mockElement.value).toBe("")
    })

    it("BDI-clear-ce: Should clear a contenteditable before typing when clearBefore is set", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockDocument.querySelector.mockReturnValue(mockElement)
      const order: string[] = []
      vi.mocked(clearInput).mockReset()
      vi.mocked(clearInput).mockImplementation(() => {
        order.push("clear")
      })
      mockInputContentEditable.mockImplementation(async () => {
        order.push("type")
        return true
      })

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".editor",
        selectorType: SelectorType.css,
        label: "Editor",
        value: "test text",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearInput).toHaveBeenCalledWith(mockElement)
      expect(order).toEqual(["clear", "type"])
    })

    it("BDI-clear-best-effort: Should clear only leftover text when clearBeforeIfPossible is set", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      vi.mocked(clearInput).mockClear()
      vi.mocked(clearLeftoverInput).mockClear()

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "test text",
        clearBeforeIfPossible: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearLeftoverInput).toHaveBeenCalledWith(mockElement)
      expect(clearInput).not.toHaveBeenCalled()
    })

    it("BDI-clear-deferred: Should defer the clear when the element is a select", async () => {
      mockDocument.querySelector.mockReturnValue(mockElements.select)

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: "select",
        selectorType: SelectorType.css,
        label: "Model",
        value: "gpt",
        clearBeforeIfPossible: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true, undefined, { clearDeferred: true }])
    })

    it("BDI-select: Should select the option of a select element", async () => {
      const select = mockElements.select
      select.value = "claude"
      const onChange = vi.fn()
      select.addEventListener("change", onChange)
      mockDocument.querySelector.mockReturnValue(select)

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: "select",
        selectorType: SelectorType.css,
        label: "Model",
        value: "gpt",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(select.value).toBe("gpt")
      expect(onChange).toHaveBeenCalledTimes(1)
    })

    it("BDI-select-invalid: Should fail and keep the selection when no option matches", async () => {
      const select = mockElements.select
      select.value = "claude"
      mockDocument.querySelector.mockReturnValue(select)

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: "select",
        selectorType: SelectorType.css,
        label: "Model",
        value: "GPT-4",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([false, "Invalid value for: Model"])
      expect(select.value).toBe("claude")
    })

    it("BDI-date: Should replace the value of a date input instead of appending", async () => {
      const date = mockElements.date
      date.value = "2026-01-01"
      const onInput = vi.fn()
      const onChange = vi.fn()
      date.addEventListener("input", onInput)
      date.addEventListener("change", onChange)
      mockDocument.querySelector.mockReturnValue(date)

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: "input[type=date]",
        selectorType: SelectorType.css,
        label: "Date",
        value: "2026-02-02",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(date.value).toBe("2026-02-02")
      expect(onInput).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledTimes(1)
    })

    it("BDI-clear-deferred-empty: Should defer the clear when the value is empty", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      vi.mocked(clearLeftoverInput).mockClear()

      const result = await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "",
        clearBeforeIfPossible: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true, undefined, { clearDeferred: true }])
      expect(clearLeftoverInput).not.toHaveBeenCalled()
    })

    it("BDI-no-clear: Should not clear when clearBefore is not set", async () => {
      const mockElement = mockElements.input
      mockElement.value = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)
      vi.mocked(clearInput).mockClear()

      await BackgroundTabPageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "test text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(clearInput).not.toHaveBeenCalled()
    })

    it("BDI-01: Should input text into HTMLInputElement", async () => {
      const mockElement = mockElements.input
      mockElement.value = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "test text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockElement.value).toBe("existingtest text")
      expect(mockElement.selectionStart).toBe(17) // Length of combined text
      expect(mockElement.selectionEnd).toBe(17)
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(2) // input and change events
    })

    it("BDI-02: Should input text into HTMLTextAreaElement", async () => {
      const mockElement = mockElements.textarea
      mockElement.value = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".textarea-field",
        selectorType: SelectorType.css,
        label: "Textarea Field",
        value: "test text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockElement.value).toBe("existingtest text")
      expect(mockElement.selectionStart).toBe(17)
      expect(mockElement.selectionEnd).toBe(17)
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(2)
    })

    it("BDI-03: Should input text into ContentEditable element", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockElement.innerText = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockInputContentEditable.mockImplementation(
        async (element: any, value: string) => {
          element.innerText = element.innerText + value
        },
      )

      const mockRange = {
        selectNodeContents: vi.fn(),
        collapse: vi.fn(),
      }
      const mockSelection = {
        removeAllRanges: vi.fn(),
        addRange: vi.fn(),
      }
      mockDocument.createRange.mockReturnValue(mockRange)
      mockWindow.getSelection.mockReturnValue(mockSelection)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "test text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockElement.innerText).toBe("existingtest text")
      expect(mockInputContentEditable).toHaveBeenCalledWith(
        mockElement,
        "test text",
        1,
        null,
      )
    })

    it("BDI-03b: Should preserve line breaks in ContentEditable element", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockElement.innerText = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockInputContentEditable.mockImplementation(
        async (element: any, value: string) => {
          element.innerText = element.innerText + value
        },
      )

      const mockRange = {
        selectNodeContents: vi.fn(),
        collapse: vi.fn(),
      }
      const mockSelection = {
        removeAllRanges: vi.fn(),
        addRange: vi.fn(),
      }
      mockDocument.createRange.mockReturnValue(mockRange)
      mockWindow.getSelection.mockReturnValue(mockSelection)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "line1\nline2\nline3",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockElement.innerText).toBe("existingline1\nline2\nline3")
      expect(mockInputContentEditable).toHaveBeenCalledWith(
        mockElement,
        "line1\nline2\nline3",
        1,
        null,
      )
    })

    it("BDI-04: Should replace selectedText variable", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockSafeInterpolate.mockImplementation(
        (template: string, vars: Record<string, string>) => {
          return template.replace("{{selectedText}}", vars["{{selectedText}}"])
        },
      )

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "Selected: {{selectedText}}",
        srcUrl: "",
        selectedText: "hello world",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "Selected: {{selectedText}}",
        expect.objectContaining({
          "{{selectedText}}": "hello world",
        }),
      )
    })

    it("BDI-05: Should replace URL variable", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockSafeInterpolate.mockImplementation(
        (template: string, vars: Record<string, string>) => {
          return template.replace("{{url}}", vars["{{url}}"])
        },
      )

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "URL: {{url}}",
        srcUrl: "https://example.com",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "URL: {{url}}",
        expect.objectContaining({
          "{{url}}": "https://example.com",
        }),
      )
    })

    it("BDI-06: Should replace clipboard variable", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockSafeInterpolate.mockImplementation(
        (template: string, vars: Record<string, string>) => {
          return template.replace("{{clipboard}}", vars["{{clipboard}}"])
        },
      )

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "Clipboard: {{clipboard}}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "copied text",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "Clipboard: {{clipboard}}",
        expect.objectContaining({
          "{{clipboard}}": "copied text",
        }),
      )
    })

    it("BDI-07: Should replace multiple variables", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockSafeInterpolate.mockImplementation(
        (template: string, vars: Record<string, string>) => {
          let result = template
          Object.entries(vars).forEach(([key, value]) => {
            result = result.replace(key, value as string)
          })
          return result
        },
      )

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{selectedText}} from {{url}} in {{clipboard}}",
        srcUrl: "https://example.com",
        selectedText: "hello",
        clipboardText: "clipboard",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{selectedText}} from {{url}} in {{clipboard}}",
        expect.objectContaining({
          "{{selectedText}}": "hello",
          "{{url}}": "https://example.com",
          "{{clipboard}}": "clipboard",
        }),
      )
    })

    it("BDI-08: Should handle brace escaping", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockSafeInterpolate.mockReturnValue("test {value}")

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "test {value}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      await BackgroundTabPageActionDispatcher.input(param as any)

      // The value should be escaped after interpolation
      expect(mockElement.value).toContain("test {value}")
    })

    it("BDI-09: Should append to existing value", async () => {
      const mockElement = mockElements.input
      mockElement.value = "existing text"
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: " appended",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockElement.value).toBe("existing text appended")
    })

    it("BDI-10: Should set cursor position correctly", async () => {
      const mockElement = mockElements.input
      mockElement.value = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: " text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      await BackgroundTabPageActionDispatcher.input(param as any)

      const expectedLength = "existing text".length
      expect(mockElement.selectionStart).toBe(expectedLength)
      expect(mockElement.selectionEnd).toBe(expectedLength)
    })

    it("BDI-11: Should dispatch input and change events", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)

      const eventTypes: string[] = []
      mockElement.dispatchEvent = vi.fn().mockImplementation((event) => {
        eventTypes.push(event.type)
      })

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "test",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      await BackgroundTabPageActionDispatcher.input(param as any)

      expect(eventTypes).toEqual(["input", "change"])
      expect(mockElement.dispatchEvent).toHaveBeenCalledTimes(2)
    })

    it("BDI-12: Should skip processing when value is empty", async () => {
      const mockElement = mockElements.input
      mockElement.value = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEmpty.mockReturnValue(true)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockElement.value).toBe("existing") // Should remain unchanged
      expect(mockElement.dispatchEvent).not.toHaveBeenCalled()
    })

    it("BDI-13: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found",
        value: "test",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const resultPromise = BackgroundTabPageActionDispatcher.input(
        param as any,
      )
      vi.advanceTimersByTime(1100) // Advance beyond timeout (1000ms)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })

    it("BDI-14: Should include lang variable in the variable map", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockGetUILanguage.mockReturnValue("ja")

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{lang}}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      await BackgroundTabPageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{lang}}",
        expect.objectContaining({
          "{{lang}}": "ja",
        }),
      )
    })

    it("BDI-15: Should replace multiple variables including lang", async () => {
      const mockElement = mockElements.input
      mockElement.value = ""
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockGetUILanguage.mockReturnValue("zh-CN")
      mockSafeInterpolate.mockImplementation(
        (template: string, vars: Record<string, string>) => {
          let result = template
          Object.entries(vars).forEach(([key, value]) => {
            result = result.replace(key, value as string)
          })
          return result
        },
      )

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{selectedText}} ({{lang}})",
        srcUrl: "https://example.com",
        selectedText: "hello",
        clipboardText: "",
      }

      const result = await BackgroundTabPageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{selectedText}} ({{lang}})",
        expect.objectContaining({
          "{{selectedText}}": "hello",
          "{{url}}": "https://example.com",
          "{{lang}}": "zh-CN",
        }),
      )
    })
  })

  describe("BackgroundTabPageActionDispatcher.filePaste", () => {
    const baseParam = {
      type: PAGE_ACTION_EVENT.filePaste,
      selector: ".chat-input",
      selectorType: SelectorType.css,
      label: "Paste page HTML",
      value: "{{pageHtml}}",
      fileName: "my-page.html",
      fileType: "text/html",
    }

    it("BDF-01: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const resultPromise = BackgroundTabPageActionDispatcher.filePaste({
        ...baseParam,
        selector: ".not-found",
      } as any)
      vi.advanceTimersByTime(1100)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Paste page HTML"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it("BDF-02: Should paste into the found element", async () => {
      const mockElement = mockElements.filePasteTarget
      mockDocument.querySelector.mockReturnValue(mockElement)
      const param = { ...baseParam, pageHtml: "<h1>Page</h1>" }

      const result = await BackgroundTabPageActionDispatcher.filePaste(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockElement.focus).toHaveBeenCalled()
      expect(pastedFile(mockElement).name).toBe("my-page.html")
    })

    it("BDF-03: Should wait for the element to appear without requestAnimationFrame", async () => {
      const mockElement = mockElements.filePasteTarget
      mockDocument.querySelector.mockReturnValue(null)
      // requestAnimationFrame doesn't run in a hidden tab, so the polling
      // must not depend on it.
      const raf = vi.fn()
      vi.stubGlobal("requestAnimationFrame", raf)

      const resultPromise = BackgroundTabPageActionDispatcher.filePaste({
        ...baseParam,
        pageHtml: "<p>late</p>",
      } as any)
      mockDocument.querySelector.mockReturnValue(mockElement)
      vi.advanceTimersByTime(150)

      const result = await resultPromise

      expect(result).toEqual([true])
      expect(raf).not.toHaveBeenCalled()
      expect(pastedFile(mockElement).name).toBe("my-page.html")
    })
  })

  describe("BackgroundTabPageActionDispatcher.scroll", () => {
    it("BDS-01: Should execute scroll successfully", async () => {
      const param = {
        type: PAGE_ACTION_EVENT.click,
        x: 100,
        y: 200,
        label: "Scroll",
      }

      const result = await BackgroundTabPageActionDispatcher.scroll(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockWindow.scrollTo).toHaveBeenCalledWith({
        top: 200,
        left: 100,
      })
    })

    it("BDS-02: Should scroll to origin (0,0)", async () => {
      const param = {
        type: PAGE_ACTION_EVENT.click,
        x: 0,
        y: 0,
        label: "Scroll to top",
      }

      const result = await BackgroundTabPageActionDispatcher.scroll(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockWindow.scrollTo).toHaveBeenCalledWith({
        top: 0,
        left: 0,
      })
    })

    it("BDS-03: Should handle large coordinate values", async () => {
      const param = {
        type: PAGE_ACTION_EVENT.click,
        x: 10000,
        y: 20000,
        label: "Large scroll",
      }

      const result = await BackgroundTabPageActionDispatcher.scroll(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockWindow.scrollTo).toHaveBeenCalledWith({
        top: 20000,
        left: 10000,
      })
    })

    it("BDS-05: Should handle negative coordinate values", async () => {
      const param = {
        type: PAGE_ACTION_EVENT.click,
        x: -100,
        y: -200,
        label: "Negative scroll",
      }

      const result = await BackgroundTabPageActionDispatcher.scroll(
        param as any,
      )

      expect(result).toEqual([true])
      expect(mockWindow.scrollTo).toHaveBeenCalledWith({
        top: -200,
        left: -100,
      })
    })
  })
})
