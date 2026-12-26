import userEvent from "@testing-library/user-event"
import {
  isEditable,
  isTextControl,
  inputContentEditable,
  inputTextControl,
  isFreeTextControl,
  clearInput,
  clearLeftoverInput,
  isNonTextInput,
  setChosenValue,
} from "@/services/dom"
import { isMac, isEmpty } from "@/lib/utils"
import { waitForElement, resolveClickTarget } from "./elementWait"
import { resolveActionVariables, runFilePaste } from "./helper"

// Delay between the lines of a text to input, in milliseconds.
const LINE_INTERVAL_MS = 10

// Longest text of an input typed with the events of each key.
const KEY_TYPING_MAX_LENGTH = 100

/**
 * Whether to enter the text by the line, or else with the events of each key.
 * An input gets the keys for a short text, as the page may filter them, or
 * move the focus on input (e.g. the boxes of a one-time code). Elements
 * without free text need the keys as well, e.g. a number input drops the
 * characters it does not accept.
 */
const entersByLine = (
  el: Element,
  text: string,
): el is HTMLTextAreaElement | HTMLInputElement =>
  isFreeTextControl(el) &&
  (el instanceof HTMLTextAreaElement || text.length > KEY_TYPING_MAX_LENGTH)

export type { PageAction, ActionReturn } from "./pageActionTypes"
import type { PageAction, ActionReturn } from "./pageActionTypes"

export const PageActionDispatcher = {
  navigate: async (param: PageAction.Navigate): ActionReturn => {
    window.location.href = param.url
    return [true]
  },

  click: async (param: PageAction.Click): ActionReturn => {
    console.debug(`Clicking element: ${param.label} (${param.selector})`)
    const { skip, error, element } = await resolveClickTarget(param, () =>
      waitForElement(param.selector, param.selectorType),
    )
    if (skip) return [true]
    if (error) return [false, error]
    if (!element) {
      console.warn(`Element not found for: ${param.selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    const user = userEvent.setup()
    await user.click(element)
    return [true]
  },

  doubleClick: async (param: PageAction.Click): ActionReturn => {
    const element = await waitForElement(param.selector, param.selectorType)
    if (!element) {
      console.warn(`Element not found for: ${param.selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    const user = userEvent.setup()
    await user.dblClick(element)
    return [true]
  },

  tripleClick: async (param: PageAction.Click): ActionReturn => {
    const element = await waitForElement(param.selector, param.selectorType)
    if (!element) {
      console.warn(`Element not found for: ${param.selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    const user = userEvent.setup()
    await user.tripleClick(element)
    return [true]
  },

  keyboard: async (param: PageAction.Keyboard): ActionReturn => {
    const { label, targetSelector, selectorType, ...p } = param
    const element = await waitForElement(targetSelector, selectorType)
    if (element == null) {
      console.warn(`Element not found for: ${targetSelector}`)
      return [false, `Element not found: ${label}`]
    }

    // Ctrl <-> Meta key conversion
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

    const element = await waitForElement(selector, selectorType)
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
        (isEditable(element) || isTextControl(element))
      ) {
        clearInput(element)
      } else if (
        param.clearBeforeIfPossible &&
        !isEmpty(value) &&
        !isNonTextInput(element)
      ) {
        // Best effort: a select or date input holds no typed text to clear.
        clearLeftoverInput(element)
      }
      if (!isEmpty(value)) {
        // Select and non-text inputs (date, color, ...) take a chosen value.
        if (isNonTextInput(element)) {
          if (!setChosenValue(element, value)) {
            return [false, `Invalid value for: ${param.label}`]
          }
          // Nothing to clear here; clear the next input instead.
          return param.clearBeforeIfPossible
            ? [true, undefined, { clearDeferred: true }]
            : [true]
        }

        if (isEditable(element)) {
          await inputContentEditable(element, value, LINE_INTERVAL_MS, null)
        } else {
          if (param.clearBefore && !isTextControl(element)) {
            // Fail rather than send the new text appended to a stale input.
            return [false, `Cannot clear the input: ${param.label}`]
          }
          // Ensure focus before typing, since preceding click may have been
          // removed by recording optimization in serviceWorker.ts.
          element.focus()
          if (entersByLine(element, value)) {
            await inputTextControl(element, value, LINE_INTERVAL_MS)
          } else {
            // Without a delay between the keys, unless the text goes on in
            // the next input: the page may take a moment to move the focus.
            const overflows =
              element instanceof HTMLInputElement &&
              element.maxLength >= 0 &&
              value.length > element.maxLength
            const user = userEvent.setup({ delay: overflows ? 0 : null })
            // Escaped to be literal, not user-event keyboard descriptors.
            const keys = value.replaceAll("{", "{{").replaceAll("[", "[[")
            await user.type(element, keys, { skipClick: true })
          }
        }
      } else if (param.clearBeforeIfPossible) {
        // Nothing was entered; clear before the next input that enters text.
        return [true, undefined, { clearDeferred: true }]
      }
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  filePaste: (param: PageAction.FilePasteExec): ActionReturn =>
    runFilePaste(param),

  scroll: async (param: PageAction.Scroll): ActionReturn => {
    return new Promise((resolve) => {
      const scrollTimeout = setTimeout(() => {
        console.warn("Scroll timeout")
        window.removeEventListener("scrollend", onScrollend)
        resolve([true])
      }, 1000)

      const onScrollend = () => {
        // console.log('Scroll complete')
        clearTimeout(scrollTimeout)
        window.removeEventListener("scrollend", onScrollend)
        resolve([true])
      }

      window.addEventListener("scrollend", onScrollend)
      window.scrollTo({ top: param.y, left: param.x, behavior: "smooth" })
    })
  },
}
