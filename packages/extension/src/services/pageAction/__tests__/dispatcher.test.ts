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
    isEditable: vi.fn(),
    isTextControl: (el: Element) =>
      el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement,
    inputContentEditable: vi.fn(),
    inputTextControl: vi.fn(),
    isFreeTextControl: actual.isFreeTextControl,
    clearInput: vi.fn(),
    clearLeftoverInput: vi.fn(),
    isNonTextInput: actual.isNonTextInput,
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

vi.mock("@testing-library/user-event", () => ({
  default: {
    setup: vi.fn(),
  },
}))

vi.mock("@/const", async () => {
  const actual = await vi.importActual("@/const")
  return {
    ...actual,
    PAGE_ACTION_TIMEOUT: 1000, // Reduce timeout for faster tests
  }
})

// Import modules after mocking
import { PageActionDispatcher } from "../dispatcher"
import {
  getElementByXPath,
  isValidXPath,
  isEditable,
  inputContentEditable,
  inputTextControl,
  clearInput,
  clearLeftoverInput,
} from "@/services/dom"
import { safeInterpolate, isMac, isEmpty } from "@/lib/utils"
import { getUILanguage } from "@/services/i18n"
import userEvent from "@testing-library/user-event"

// Get references to mocked functions
const mockGetElementByXPath = getElementByXPath as any
const mockIsValidXPath = isValidXPath as any
const mockIsEditable = isEditable as any
const mockInputContentEditable = inputContentEditable as any
const mockSafeInterpolate = safeInterpolate as any
const mockIsMac = isMac as any
const mockIsEmpty = isEmpty as any
const mockGetUILanguage = getUILanguage as any
const mockUserEventSetup = (userEvent as any).setup as ReturnType<typeof vi.fn>

// Mock console methods
const mockConsole = {
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
}

// beforeEach replaces global.document with a plain mock, so capture the real
// createElement now to build fresh elements inside tests (e.g. for the
// clickable-condition tests, which need a real, mutable button per test).
const realCreateElement = document.createElement.bind(document)

// Mock DOM elements
const mockElements = {
  select: (() => {
    const select = document.createElement("select")
    const option = document.createElement("option")
    option.value = "gpt"
    select.appendChild(option)
    return select
  })(),
  input: (() => {
    const input = document.createElement("input") as HTMLInputElement
    input.value = ""
    input.focus = vi.fn()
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
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  getSelection: vi.fn(() => ({
    removeAllRanges: vi.fn(),
    addRange: vi.fn(),
  })),
}

// userEvent mock instance returned by setup()
let mockUserInstance: {
  type: ReturnType<typeof vi.fn>
  click: ReturnType<typeof vi.fn>
  dblClick: ReturnType<typeof vi.fn>
  tripleClick: ReturnType<typeof vi.fn>
}

describe("PageActionDispatcher", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.clearAllMocks()
    mockConsole.warn.mockClear()

    // Setup userEvent mock instance
    mockUserInstance = {
      type: vi.fn(),
      click: vi.fn(),
      dblClick: vi.fn(),
      tripleClick: vi.fn(),
    }
    mockUserEventSetup.mockReturnValue(mockUserInstance)

    // Reset mock implementations
    mockGetElementByXPath.mockReturnValue(null)
    mockIsValidXPath.mockReturnValue(true)
    mockIsEditable.mockReturnValue(false)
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
    mockElements.contentEditableDiv.innerText = ""
    mockElements.input.dispatchEvent = vi.fn()
    mockElements.div.dispatchEvent = vi.fn()
    mockElements.contentEditableDiv.dispatchEvent = vi.fn()
    mockElements.input.focus = vi.fn()
    // Returns false: the editor takes (cancels) the paste.
    mockElements.filePasteTarget.dispatchEvent = vi.fn(() => false)
    mockElements.filePasteTarget.focus = vi.fn()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe("PageActionDispatcher.click", () => {
    it("PDC-01: Should execute click with CSS selector successfully", async () => {
      const mockElement = mockElements.div
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".click-button",
        selectorType: SelectorType.css,
        label: "Click Button",
      }

      const result = await PageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockUserInstance.click).toHaveBeenCalledWith(mockElement)
    })

    it("PDC-02: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found Button",
      }

      const resultPromise = PageActionDispatcher.click(param as any)
      vi.advanceTimersByTime(1100)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found Button"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })

    it("PDC-03: Should find element with XPath selector", async () => {
      const mockElement = mockElements.div
      mockGetElementByXPath.mockReturnValue(mockElement)
      mockIsValidXPath.mockReturnValue(true)

      const param = {
        type: PAGE_ACTION_EVENT.click,
        selector: "//button[@id='test']",
        selectorType: SelectorType.xpath,
        label: "XPath Button",
      }

      const result = await PageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockIsValidXPath).toHaveBeenCalledWith("//button[@id='test']")
      expect(mockGetElementByXPath).toHaveBeenCalledWith("//button[@id='test']")
    })

    it("PDC-04: Should click as soon as the element becomes clickable (condition=waitUntil clickable)", async () => {
      const button = realCreateElement("button")
      button.disabled = true
      // jsdom doesn't perform layout, so getBoundingClientRect always
      // reports zero size; stub it to simulate a rendered, sized element.
      button.getBoundingClientRect = vi.fn(() => ({
        width: 10,
        height: 10,
      })) as any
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

      const resultPromise = PageActionDispatcher.click(param as any)

      // First poll tick sees the element still disabled.
      await vi.advanceTimersByTimeAsync(60)
      expect(mockUserInstance.click).not.toHaveBeenCalled()

      // Element becomes enabled before the next poll tick.
      button.disabled = false
      await vi.advanceTimersByTimeAsync(60)

      const result = await resultPromise

      expect(result).toEqual([true])
      expect(mockUserInstance.click).toHaveBeenCalledWith(button)
    })

    it("PDC-04b: Should click the match that satisfied the condition, not a hidden first match", async () => {
      const hidden = realCreateElement("button")
      const visible = realCreateElement("button")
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

      const result = await PageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockUserInstance.click).toHaveBeenCalledWith(visible)
    })

    it("PDC-05: Should time out with a message describing why the element never became clickable", async () => {
      const button = realCreateElement("button")
      button.disabled = true
      button.getBoundingClientRect = vi.fn(() => ({
        width: 10,
        height: 10,
      })) as any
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

      const resultPromise = PageActionDispatcher.click(param as any)
      await vi.advanceTimersByTimeAsync(2100)
      const result = await resultPromise

      expect(result).toEqual([
        false,
        "Element not clickable (disabled): Submit",
      ])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        expect.stringContaining("Failing conditions: [disabled]"),
        button,
      )
    })

    it("PDC-06: Should time out with 'Element not found' when the element never appears (condition=waitUntil clickable)", async () => {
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

      const resultPromise = PageActionDispatcher.click(param as any)
      await vi.advanceTimersByTimeAsync(2100)
      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Missing"])
    })

    it("PDC-07: Should skip the click when the condition selector's value is empty (actionType=skip)", async () => {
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

      const result = await PageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockUserInstance.click).not.toHaveBeenCalled()
    })

    it("PDC-08: Should proceed with the click when the condition selector's value is not empty (actionType=skip)", async () => {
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

      const result = await PageActionDispatcher.click(param as any)

      expect(result).toEqual([true])
      expect(mockUserInstance.click).toHaveBeenCalledWith(mockElements.div)
    })

    it("PDC-09: Should wait until the condition is met before clicking (actionType=waitUntil)", async () => {
      mockDocument.querySelector.mockImplementation((selector: string) => {
        if (selector === ".input") return mockElements.input
        if (selector === ".submit") return mockElements.div
        return null
      })
      mockElements.input.value = "still typing"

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

      const resultPromise = PageActionDispatcher.click(param as any)

      // First poll tick sees the input still non-empty.
      await vi.advanceTimersByTimeAsync(60)
      expect(mockUserInstance.click).not.toHaveBeenCalled()

      // Input becomes empty before the next poll tick.
      mockElements.input.value = ""
      await vi.advanceTimersByTimeAsync(60)

      const result = await resultPromise

      expect(result).toEqual([true])
      expect(mockUserInstance.click).toHaveBeenCalledWith(mockElements.div)
    })
  })

  describe("PageActionDispatcher.input", () => {
    it("PDI-01: Should input text into an input via userEvent.type without delays", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input-field",
        selectorType: SelectorType.css,
        label: "Input Field",
        value: "hello",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await PageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockUserEventSetup).toHaveBeenCalledWith({ delay: null })
      expect(mockUserInstance.type).toHaveBeenCalledWith(mockElement, "hello", {
        skipClick: true,
      })
      expect(inputTextControl).not.toHaveBeenCalled()
    })

    it("PDI-02: Should input text into a contenteditable element via inputContentEditable", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(true)
      mockInputContentEditable.mockResolvedValue(undefined)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "test text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await PageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockInputContentEditable).toHaveBeenCalledWith(
        mockElement,
        "test text",
        10,
        null,
      )
    })

    it("PDI-03: Should include lang variable in the variable map", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)
      mockGetUILanguage.mockReturnValue("ja")

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{lang}}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{lang}}",
        expect.objectContaining({
          "{{lang}}": "ja",
        }),
      )
    })

    it("PDI-04: Should pass all variables to safeInterpolate including lang", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)
      mockGetUILanguage.mockReturnValue("fr")

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{selectedText}} {{url}} {{clipboard}} {{lang}}",
        srcUrl: "https://example.com",
        selectedText: "hello",
        clipboardText: "copied",
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{selectedText}} {{url}} {{clipboard}} {{lang}}",
        expect.objectContaining({
          "{{selectedText}}": "hello",
          "{{url}}": "https://example.com",
          "{{clipboard}}": "copied",
          "{{lang}}": "fr",
        }),
      )
    })

    it("PDI-05: Should use different lang values based on getUILanguage result", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)
      mockGetUILanguage.mockReturnValue("zh-CN")

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "Reply in {{lang}}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "Reply in {{lang}}",
        expect.objectContaining({
          "{{lang}}": "zh-CN",
        }),
      )
    })

    it("PDI-06: Should replace selectedText variable", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "Selected: {{selectedText}}",
        srcUrl: "",
        selectedText: "hello world",
        clipboardText: "",
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "Selected: {{selectedText}}",
        expect.objectContaining({
          "{{selectedText}}": "hello world",
        }),
      )
    })

    it("PDI-07: Should replace URL variable", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "URL: {{url}}",
        srcUrl: "https://example.com",
        selectedText: "",
        clipboardText: "",
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "URL: {{url}}",
        expect.objectContaining({
          "{{url}}": "https://example.com",
        }),
      )
    })

    it("PDI-08: Should replace clipboard variable", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "Clipboard: {{clipboard}}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "copied text",
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "Clipboard: {{clipboard}}",
        expect.objectContaining({
          "{{clipboard}}": "copied text",
        }),
      )
    })

    it("PDI-09: Should skip processing when value is empty", async () => {
      const mockElement = mockElements.input
      mockElement.value = "existing"
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEmpty.mockReturnValue(true)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const result = await PageActionDispatcher.input(param as any)

      expect(result).toEqual([true])
      expect(mockUserInstance.type).not.toHaveBeenCalled()
      expect(inputTextControl).not.toHaveBeenCalled()
      expect(mockInputContentEditable).not.toHaveBeenCalled()
    })

    it("PDI-10: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Not Found",
        value: "test",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      }

      const resultPromise = PageActionDispatcher.input(param as any)
      vi.advanceTimersByTime(1100)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Not Found"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })

    it("PDI-11: Should include user variables in the variable map", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{myVar}}",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
        userVariables: [{ name: "myVar", value: "custom value" }],
      }

      await PageActionDispatcher.input(param as any)

      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{myVar}}",
        expect.objectContaining({
          myVar: "custom value",
        }),
      )
    })

    it("PDI-12: Should resolve a user variable in an input step", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)

      const param = {
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "{{Prompt}}",
        srcUrl: "https://example.com",
        selectedText: "test selection",
        clipboardText: "",
        userVariables: [
          { name: "Prompt", value: "Summarize: {{selectedText}}" },
        ],
      }

      await PageActionDispatcher.input(param as any)

      // The user variable's own value is resolved against the built-ins first.
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "Summarize: {{selectedText}}",
        expect.objectContaining({
          "{{selectedText}}": "test selection",
        }),
      )
      // The step value is then resolved with that variable available.
      expect(mockSafeInterpolate).toHaveBeenCalledWith(
        "{{Prompt}}",
        expect.objectContaining({
          Prompt: expect.any(String),
        }),
      )
    })

    it("PDI-clear: Should clear the existing text before inputting when clearBefore is set", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(true)
      mockInputContentEditable.mockResolvedValue(undefined)
      const order: string[] = []
      vi.mocked(clearInput).mockImplementation(() => {
        order.push("clear")
      })
      mockInputContentEditable.mockImplementation(async () => {
        order.push("input")
      })

      await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "test text",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(order).toEqual(["clear", "input"])
    })

    it("PDI-clear-empty: Should clear the restored text even when the value is empty", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(true)
      vi.mocked(clearInput).mockClear()
      mockInputContentEditable.mockClear()

      const result = await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearInput).toHaveBeenCalledWith(mockElement)
      expect(mockInputContentEditable).not.toHaveBeenCalled()
    })

    it("PDI-no-clear-empty: Should leave the text when the value is empty and clearBefore is not set", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(true)
      vi.mocked(clearInput).mockClear()

      const result = await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearInput).not.toHaveBeenCalled()
    })

    it("PDI-no-clear: Should not clear the existing text when clearBefore is not set", async () => {
      const mockElement = mockElements.contentEditableDiv
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(true)
      mockInputContentEditable.mockResolvedValue(undefined)
      vi.mocked(clearInput).mockClear()

      await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".contenteditable",
        selectorType: SelectorType.css,
        label: "ContentEditable",
        value: "test text",
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(clearInput).not.toHaveBeenCalled()
    })

    it("PDI-clear-input: Should clear an input element before typing when clearBefore is set", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)
      vi.mocked(clearInput).mockClear()

      await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".textarea",
        selectorType: SelectorType.css,
        label: "Textarea",
        value: "hello",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(clearInput).toHaveBeenCalledWith(mockElement)
    })

    it("PDI-clear-best-effort: Should clear only leftover text when clearBeforeIfPossible is set", async () => {
      const mockElement = mockElements.input
      mockDocument.querySelector.mockReturnValue(mockElement)
      mockIsEditable.mockReturnValue(false)
      vi.mocked(clearInput).mockClear()
      vi.mocked(clearLeftoverInput).mockClear()

      const result = await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "hello",
        clearBeforeIfPossible: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(clearLeftoverInput).toHaveBeenCalledWith(mockElement)
      expect(clearInput).not.toHaveBeenCalled()
    })

    it("PDI-clear-best-effort-unsupported: Should keep typing when the element cannot be cleared", async () => {
      mockDocument.querySelector.mockReturnValue(mockElements.div)
      mockIsEditable.mockReturnValue(false)
      mockUserInstance.type.mockClear()

      const result = await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".div",
        selectorType: SelectorType.css,
        label: "Div",
        value: "hello",
        clearBeforeIfPossible: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true])
      expect(mockUserInstance.type).toHaveBeenCalled()
    })

    it("PDI-clear-deferred: Should defer the clear when the element is a select", async () => {
      const select = mockElements.select
      mockDocument.querySelector.mockReturnValue(select)
      vi.mocked(clearLeftoverInput).mockClear()

      const result = await PageActionDispatcher.input({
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
      expect(select.value).toBe("gpt")
      expect(clearLeftoverInput).not.toHaveBeenCalled()
    })

    it("PDI-select-invalid: Should fail and keep the selection when no option matches", async () => {
      const select = mockElements.select
      select.value = "gpt"
      mockDocument.querySelector.mockReturnValue(select)

      const result = await PageActionDispatcher.input({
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
      expect(select.value).toBe("gpt")
    })

    it("PDI-clear-deferred-empty: Should defer the clear when the value is empty", async () => {
      mockDocument.querySelector.mockReturnValue(mockElements.input)
      mockIsEditable.mockReturnValue(false)
      vi.mocked(clearLeftoverInput).mockClear()

      const result = await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".input",
        selectorType: SelectorType.css,
        label: "Input",
        value: "",
        clearBeforeIfPossible: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([true, undefined, { clearDeferred: true }])
      expect(clearLeftoverInput).not.toHaveBeenCalled()
    })

    it("PDI-clear-unsupported: Should fail without typing when the element cannot be cleared", async () => {
      mockDocument.querySelector.mockReturnValue(mockElements.div)
      mockIsEditable.mockReturnValue(false)
      vi.mocked(clearInput).mockClear()

      const result = await PageActionDispatcher.input({
        type: PAGE_ACTION_EVENT.input,
        selector: ".div",
        selectorType: SelectorType.css,
        label: "Div",
        value: "hello",
        clearBefore: true,
        srcUrl: "",
        selectedText: "",
        clipboardText: "",
      } as any)

      expect(result).toEqual([false, "Cannot clear the input: Div"])
      expect(clearInput).not.toHaveBeenCalled()
      expect(mockUserInstance.type).not.toHaveBeenCalled()
    })
  })

  describe("PageActionDispatcher.filePaste", () => {
    it("PDF-01: Should return error when element not found", async () => {
      mockDocument.querySelector.mockReturnValue(null)

      const param = {
        type: PAGE_ACTION_EVENT.filePaste,
        selector: ".not-found",
        selectorType: SelectorType.css,
        label: "Paste HTML",
        value: "{{pageHtml}}",
        fileName: "page.html",
        fileType: "text/html",
        pageHtml: "<p>hi</p>",
      }

      const resultPromise = PageActionDispatcher.filePaste(param as any)
      vi.advanceTimersByTime(1100)

      const result = await resultPromise

      expect(result).toEqual([false, "Element not found: Paste HTML"])
      expect(mockConsole.warn).toHaveBeenCalledWith(
        "Element not found for: .not-found",
      )
    })

    it("PDF-02: Should paste into the found element", async () => {
      const mockElement = mockElements.filePasteTarget
      mockDocument.querySelector.mockReturnValue(mockElement)

      const param = {
        type: PAGE_ACTION_EVENT.filePaste,
        selector: ".chat-input",
        selectorType: SelectorType.css,
        label: "Paste page HTML",
        value: "{{pageHtml}}",
        fileName: "my-page.html",
        fileType: "text/html",
        pageHtml: "<h1>Page</h1>",
      }

      const result = await PageActionDispatcher.filePaste(param as any)

      expect(result).toEqual([true])
      expect(mockElement.focus).toHaveBeenCalled()
      expect(pastedFile(mockElement).name).toBe("my-page.html")
    })
  })
})
