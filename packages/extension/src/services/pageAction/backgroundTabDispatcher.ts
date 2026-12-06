import {
  inputContentEditable,
  clearInput,
  clearLeftoverInput,
  isNonTextInput,
  setChosenValue,
  setTextControlValue,
} from "@/services/dom"
import { isMac, isEmpty } from "@/lib/utils"
import { PageAction, ActionReturn } from "./dispatcher"
import { queryElement } from "./queryElement"
import { SelectorType, PAGE_ACTION_TIMEOUT as TIMEOUT } from "@/const"
import { resolveClickCondition, BACKGROUND_TAB_POLL } from "./elementWait"
import { resolveActionVariables } from "./helper"

/**
 * Wait for an element to appear in the DOM for background tab execution.
 * Similar to dispatcher.ts's waitForElement but with longer intervals and no
 * requestAnimationFrame.
 * @param selector - CSS selector or XPath
 * @param selectorType - Type of selector
 * @param timeout - Maximum waiting time (milliseconds)
 * @returns Promise<HTMLElement | null> - Found element (null if not found)
 */
async function waitForElementInBackgroundTab(
  selector: string,
  selectorType: SelectorType,
  timeout: number = TIMEOUT,
): Promise<HTMLElement | null> {
  // Check immediately before starting polling (performance optimization)
  const elm = queryElement(selector, selectorType)
  if (elm) {
    return elm
  }

  // Start polling if element not found immediately
  const startTime = Date.now()

  return new Promise((resolve, reject) => {
    const interval = setInterval(() => {
      const elapsedTime = Date.now() - startTime
      if (elapsedTime > timeout) {
        clearInterval(interval)
        resolve(null)
        return
      }

      try {
        const element = queryElement(selector, selectorType)
        if (element) {
          clearInterval(interval)
          resolve(element)
        }
      } catch (e) {
        clearInterval(interval)
        reject(String(e))
      }
    }, 100) // Background tabs use longer intervals
  })
}

/**
 * Background tab dispatcher for PageAction execution
 * Uses direct DOM event dispatching instead of userEvent for better compatibility in background tabs
 */
export const BackgroundTabPageActionDispatcher = {
  navigate: async (param: PageAction.Navigate): ActionReturn => {
    window.location.href = param.url
    return [true]
  },

  click: async (param: PageAction.Click): ActionReturn => {
    const { selector, selectorType } = param

    if (param.condition) {
      const { skip, error } = await resolveClickCondition(
        param.condition,
        param.label,
        BACKGROUND_TAB_POLL,
      )
      if (skip) return [true]
      if (error) return [false, error]
    }

    // Background tab element resolution (no visibility check)
    const element = await waitForElementInBackgroundTab(selector, selectorType)
    if (element) {
      // Direct event dispatch instead of userEvent
      const clickEvent = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
      })
      element.dispatchEvent(clickEvent)
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  doubleClick: async (param: PageAction.Click): ActionReturn => {
    const { selector, selectorType } = param

    const element = await waitForElementInBackgroundTab(selector, selectorType)
    if (element) {
      // Double click via two consecutive click events
      const clickEvent1 = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: 1,
      })
      const clickEvent2 = new MouseEvent("dblclick", {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: 2,
      })
      element.dispatchEvent(clickEvent1)
      element.dispatchEvent(clickEvent2)
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  tripleClick: async (param: PageAction.Click): ActionReturn => {
    const { selector, selectorType } = param

    const element = await waitForElementInBackgroundTab(selector, selectorType)
    if (element) {
      // Triple click simulation
      for (let i = 0; i < 3; i++) {
        const clickEvent = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          composed: true,
          detail: i + 1,
        })
        element.dispatchEvent(clickEvent)
      }
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  keyboard: async (param: PageAction.Keyboard): ActionReturn => {
    const { label, targetSelector, selectorType, ...p } = param
    const element = await waitForElementInBackgroundTab(
      targetSelector,
      selectorType,
    )
    if (element == null) {
      console.warn(`Element not found for: ${targetSelector}`)
      return [false, `Element not found: ${label}`]
    }

    // Ctrl <-> Meta key conversion (same as original)
    if (isMac() && p.ctrlKey) {
      p.metaKey = p.ctrlKey
      p.ctrlKey = false
    } else if (!isMac() && p.metaKey) {
      p.ctrlKey = p.metaKey
      p.metaKey = false
    }

    return new Promise((resolve) => {
      const down = new KeyboardEvent("keydown", {
        ...p,
        bubbles: true,
        cancelable: true,
      })
      element.dispatchEvent(down)
      resolve([true])
    })
  },

  input: async (param: PageAction.InputExec): ActionReturn => {
    const {
      selector,
      selectorType,
      srcUrl,
      selectedText,
      clipboardText,
      userVariables,
    } = param

    const element = await waitForElementInBackgroundTab(selector, selectorType)
    if (element) {
      const value = resolveActionVariables({
        value: param.value,
        selectedText,
        srcUrl,
        clipboardText,
        userVariables,
      })

      // Nothing to clear in a select or date input, and nothing entered when
      // the value is empty; clear the next input instead.
      const clearDeferred =
        param.clearBeforeIfPossible === true &&
        (isNonTextInput(element) || isEmpty(value))

      if (!isEmpty(value)) {
        // Direct value assignment for background tabs
        if (isNonTextInput(element)) {
          // Select and non-text inputs (date, color, ...) take a chosen value,
          // which replaces the current one and has no text cursor to move.
          if (!setChosenValue(element, value)) {
            return [false, `Invalid value for: ${param.label}`]
          }
        } else if (
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement
        ) {
          if (param.clearBefore) clearInput(element)
          else if (param.clearBeforeIfPossible) clearLeftoverInput(element)
          // Set via the prototype setter so that React-managed inputs notice
          // the change; it also dispatches the input event.
          setTextControlValue(element, element.value + value)
          // Move cursor to the end of the input
          element.selectionStart = element.value.length
          element.selectionEnd = element.value.length
          element.dispatchEvent(new Event("change", { bubbles: true }))
        } else if (element.isContentEditable) {
          if (param.clearBefore) clearInput(element)
          else if (param.clearBeforeIfPossible) clearLeftoverInput(element)
          await inputContentEditable(element, value, 1, null)
        }
      }
      if (clearDeferred) return [true, undefined, { clearDeferred }]
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  filePaste: async (_param: PageAction.FilePasteExec): ActionReturn => {
    // File paste via ClipboardEvent is not supported in background tabs.
    console.warn(
      "[BackgroundDispatcher] filePaste is not supported in background tab mode.",
    )
    return [false, "filePaste is not supported in background tab mode"]
  },

  scroll: async (param: PageAction.Scroll): ActionReturn => {
    return new Promise((resolve) => {
      // For background tabs, use simple scroll without smooth behavior
      window.scrollTo({ top: param.y, left: param.x })
      resolve([true])
    })
  },
}
