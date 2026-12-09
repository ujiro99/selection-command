import userEvent from "@testing-library/user-event"
import {
  isEditable,
  isTextControl,
  inputContentEditable,
  clearInput,
} from "@/services/dom"
import { safeInterpolate, isMac, isEmpty } from "@/lib/utils"
import { INSERT, InsertSymbol } from "@/services/pageAction"
import {
  waitForElement,
  resolveClickCondition,
  conditionTarget,
} from "./elementWait"
import { resolveActionVariables } from "./helper"
import { logAiPromptTiming } from "./aiPromptTiming"

export type { PageAction, ActionReturn } from "./pageActionTypes"
import type { PageAction, ActionReturn } from "./pageActionTypes"

export const PageActionDispatcher = {
  navigate: async (param: PageAction.Navigate): ActionReturn => {
    window.location.href = param.url
    return [true]
  },

  click: async (param: PageAction.Click): ActionReturn => {
    console.debug(`Clicking element: ${param.label} (${param.selector})`)
    let target: HTMLElement | null = null
    if (param.condition) {
      const { skip, error, element } = await resolveClickCondition(
        param.condition,
        param.label,
      )
      logAiPromptTiming(`click "${param.label}": condition resolved`, {
        actionType: param.condition.actionType,
        skip,
        error,
      })
      if (skip) return [true]
      if (error) return [false, error]
      target = conditionTarget(param, element)
    }

    const element =
      target ?? (await waitForElement(param.selector, param.selectorType))
    if (element) {
      logAiPromptTiming(`click "${param.label}": clicking`, element)
    }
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
    const user = userEvent.setup()

    const element = await waitForElement(selector, selectorType)
    if (element) {
      let value = resolveActionVariables({
        value: param.value,
        selectedText,
        srcUrl,
        clipboardText,
        userVariables,
      })
      if (isEmpty(value)) {
        // Nothing to type, but still discard text restored from a previous
        // session; otherwise it would be submitted in place of the prompt.
        if (
          param.clearBefore &&
          (isEditable(element) || isTextControl(element))
        )
          clearInput(element)
      } else {
        // For select elements: set value directly and dispatch change event
        if (element instanceof HTMLSelectElement) {
          element.value = value
          element.dispatchEvent(new Event("change", { bubbles: true }))
          return [true]
        }

        // For non-text input types: set value directly and dispatch events
        if (
          element instanceof HTMLInputElement &&
          [
            "range",
            "color",
            "date",
            "datetime-local",
            "month",
            "week",
            "time",
          ].includes(element.type)
        ) {
          element.value = value
          element.dispatchEvent(new Event("input", { bubbles: true }))
          element.dispatchEvent(new Event("change", { bubbles: true }))
          return [true]
        }

        if (isEditable(element)) {
          // Discard text restored from a previous session (e.g. ChatGPT).
          if (param.clearBefore) clearInput(element)
          await inputContentEditable(element, value, 10, null)
        } else {
          // Treat input text literally instead of user-event keyboard descriptors.
          value = value.replaceAll("{", "{{").replaceAll("[", "[[")
          const isTextControl =
            element instanceof HTMLInputElement ||
            element instanceof HTMLTextAreaElement
          if (param.clearBefore && !isTextControl) {
            // Fail rather than send the new text appended to a stale input.
            return [false, `Cannot clear the input: ${param.label}`]
          }
          // Ensure focus before typing, since preceding click may have been
          // removed by recording optimization in serviceWorker.ts.
          element.focus()
          if (param.clearBefore) clearInput(element)
          await user.type(element, value, { skipClick: true })
        }
      }
    } else {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    return [true]
  },

  filePaste: async (param: PageAction.FilePasteExec): ActionReturn => {
    const {
      selector,
      selectorType,
      pageHtml,
      selectionHtml,
      fileName,
      fileType,
    } = param

    const content = safeInterpolate(param.value, {
      [InsertSymbol[INSERT.PAGE_HTML]]: pageHtml ?? "",
      [InsertSymbol[INSERT.SELECTION_HTML]]: selectionHtml ?? "",
    })

    const element = await waitForElement(selector, selectorType)
    if (!element) {
      console.warn(`Element not found for: ${selector}`)
      return [false, `Element not found: ${param.label}`]
    }

    const blob = new Blob([content], { type: fileType })
    const file = new File([blob], fileName, { type: fileType })
    const dt = new DataTransfer()
    dt.items.add(file)

    element.focus()
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      }),
    )
    return [true]
  },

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
