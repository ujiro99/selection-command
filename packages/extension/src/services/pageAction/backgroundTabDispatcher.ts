import {
  inputContentEditable,
  clearInput,
  setTextControlValue,
  isTextControl,
} from "@/services/dom"
import { isMac, isEmpty } from "@/lib/utils"
import { PageAction, ActionReturn } from "./dispatcher"
import { queryElement } from "./queryElement"
import { SelectorType, PAGE_ACTION_TIMEOUT as TIMEOUT } from "@/const"
import { resolveClickTarget, BACKGROUND_TAB_POLL } from "./elementWait"
import { resolveActionVariables, pasteFileInto } from "./helper"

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

    const { skip, error, element } = await resolveClickTarget(
      param,
      // Background tab element resolution (no visibility check)
      () => waitForElementInBackgroundTab(selector, selectorType),
      BACKGROUND_TAB_POLL,
    )
    if (skip) return [true]
    if (error) return [false, error]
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

      // Discard text restored from a previous session (e.g. ChatGPT), even
      // when there is nothing to type: it would be submitted instead.
      if (
        param.clearBefore &&
        (isTextControl(element) || element.isContentEditable)
      )
        clearInput(element)
      if (!isEmpty(value)) {
        // Direct value assignment for background tabs
        if (
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement
        ) {
          // Set via the prototype setter so that React-managed inputs notice
          // the change; it also dispatches the input event.
          setTextControlValue(element, element.value + value)
          // Move cursor to the end of the input
          element.selectionStart = element.value.length
          element.selectionEnd = element.value.length
          element.dispatchEvent(new Event("change", { bubbles: true }))
        } else if (element.isContentEditable) {
          await inputContentEditable(element, value, 1, null)
        }
      }
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  filePaste: async (param: PageAction.FilePasteExec): ActionReturn => {
    const { selector, selectorType } = param
    // A synthetic paste event reaches a hidden tab as well; only the element
    // wait must avoid requestAnimationFrame, which doesn't run there.
    const element = await waitForElementInBackgroundTab(selector, selectorType)
    if (!element) {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }
    pasteFileInto(element, param)
    return [true]
  },

  scroll: async (param: PageAction.Scroll): ActionReturn => {
    return new Promise((resolve) => {
      // For background tabs, use simple scroll without smooth behavior
      window.scrollTo({ top: param.y, left: param.x })
      resolve([true])
    })
  },
}
