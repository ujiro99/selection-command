import { generateSelector } from "@/lib/generateSelector"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { PageAction, convReadableKeysToSymbols } from "@/services/pageAction"
import {
  isTextNode,
  isSvgElement,
  isInput,
  isTextarea,
  isEditable,
} from "@/services/dom"
import { PAGE_ACTION_EVENT, SelectorType } from "@/const"
import type { PageActionStep } from "@/types"
import { isPopup, isEmpty, generateRandomID, truncate } from "@/lib/utils"

const isTargetKey = (e: KeyboardEvent): boolean => {
  if (
    [
      "Meta",
      "Control",
      "F1",
      "F2",
      "F3",
      "F4",
      "F5",
      "F6",
      "F7",
      "F8",
      "F9",
      "F10",
      "F11",
      "F12",
    ].includes(e.key)
  )
    return false
  if (["Tab", "Enter"].includes(e.key)) return true
  if (e.ctrlKey || e.metaKey) return true
  return false
}

const modifierPressed = (e: KeyboardEvent | PageAction.Keyboard): boolean => {
  return e.ctrlKey || e.metaKey || e.altKey || e.shiftKey
}

const getModifierKey = (e: KeyboardEvent | PageAction.Keyboard): string => {
  if (e.ctrlKey || e.metaKey) return "Ctrl"
  if (e.altKey) return "Alt"
  if (e.shiftKey) return "Shift"
  return ""
}

export const getKeyLabel = (e: KeyboardEvent | PageAction.Keyboard): string => {
  return modifierPressed(e) ? `${getModifierKey(e)}+${e.key}` : e.key
}

const getTimeStamp = (): number => Date.now()

const getLabel = (e: Element): string => {
  let label: string
  if (isInput(e) || isTextarea(e)) {
    label = !isEmpty(e.name)
      ? e.name
      : !isEmpty(e.placeholder)
        ? e.placeholder
        : !isEmpty(e.ariaLabel)
          ? e.ariaLabel || ""
          : e.type
  } else if (isSvgElement(e)) {
    return getLabel(e.parentNode as Element)
  } else if (e instanceof HTMLParagraphElement) {
    label =
      e.dataset.placeholder ||
      e.parentElement?.dataset.placeholder ||
      e.ariaLabel ||
      e.innerText
  } else if (e instanceof HTMLElement && isEditable(e)) {
    label =
      e.dataset.placeholder ||
      e.parentElement?.dataset.placeholder ||
      e.ariaLabel ||
      e.innerText
  } else if (e instanceof HTMLElement) {
    label = !isEmpty(e.ariaLabel) ? e.ariaLabel || "" : e.innerText
  } else {
    label = e.nodeName
  }
  return truncate(label)
}

let focusElm: HTMLElement | null = null
let focusSelector: string | null = null
let lastMouseDownTarget: HTMLElement | null = null
let rawMouseDownTarget: HTMLElement | null = null
let lastInputTarget: HTMLElement | null = null

/**
 * Selector locked at the time of the first `input` event on a contenteditable
 * element (e.g. Quill editor). Some WYSIWYG editors mutate the element's
 * class names when editing begins — for example, Quill adds `ql-blank` to the
 * editor div while it is empty and removes it on the first keystroke. Because
 * generated selectors can include class names, consecutive `input` events on
 * the very same DOM element can produce different selectors, which prevents
 * serviceWorker.ts from recognising them as the same element and combining
 * them into a single step.
 *
 * To solve this we generate the selector once (on the first `input` event,
 * after the DOM has already been updated) and reuse it for every subsequent
 * event on the same focused element. The lock is cleared whenever focus moves
 * to a different element so that unrelated editable elements get their own
 * fresh selector.
 */
let lockedInputSelector: string | null = null

/**
 * Get a CSS selector that points only to the element.
 * @param {Element} e - The element to get the selector of.
 * @param {string} type - The type of event (optional).
 * @return {string} - The selector, or an empty string if there is none.
 */
const getSelector = (e: Element | null, type?: string): string => {
  if (e == null) return ""
  const selector = generateSelector(e)
  if (selector != null) return selector

  // The key may have removed its target, so use where the focus was
  if (
    type === PAGE_ACTION_EVENT.keyboard &&
    focusSelector &&
    document.querySelector(focusSelector) != null
  ) {
    return focusSelector
  }
  return ""
}

const isInputting = (target: HTMLElement): boolean => {
  // Returns true if the target is an input element, matches the previous input event target,
  // and the focus hasn't moved
  return (
    (isInput(target) || isTextarea(target) || isEditable(target)) &&
    lastInputTarget === target &&
    focusElm === target
  )
}

interface EventsFunctions {
  [PAGE_ACTION_EVENT.click]: (e: MouseEvent) => void
  [PAGE_ACTION_EVENT.doubleClick]: (
    selector: string,
    label: string,
    id: string,
  ) => void
  [PAGE_ACTION_EVENT.tripleClick]: (
    selector: string,
    label: string,
    id: string,
  ) => void
  [PAGE_ACTION_EVENT.keyboard]: (e: KeyboardEvent) => void
  [PAGE_ACTION_EVENT.input]: (e: Event) => void
  [PAGE_ACTION_EVENT.scroll]: (e: Event) => void
}

export const PageActionListener = (() => {
  const onFocusIn = (event: FocusEvent) => {
    const newFocusElm = event.target as HTMLElement
    // Clear the locked selector whenever focus moves to a different element so
    // that the next editable element gets its own fresh selector.
    if (focusElm !== newFocusElm) {
      lockedInputSelector = null
    }
    focusElm = newFocusElm
    if (isPopup(focusElm)) return
    focusSelector = getSelector(focusElm)
  }

  const func: EventsFunctions = {
    async click(e: MouseEvent) {
      // Track raw mousedown target for label-triggered click detection
      if (e.type === "mousedown") {
        rawMouseDownTarget = e.target as HTMLElement
      }

      // Ignore click events that are triggered by mouse down event.
      if (lastMouseDownTarget === e.target && e.type === "click") {
        lastMouseDownTarget = null
        return
      } else {
        // Update the last mouse down target
        lastMouseDownTarget = e.target as HTMLElement
      }

      if (isPopup(e.target as HTMLElement)) return
      if (e.button !== 0) return // left click only

      const target = e.target as HTMLElement
      if (isInputting(target)) return

      // Skip click events on checkbox/radio triggered by a parent label element.
      // When a user clicks inside a <label>, the browser synthetically dispatches
      // a click to the associated input. We detect this by checking if the
      // rawMouseDownTarget (the physically clicked element) belongs to a label
      // that contains or references this checkbox/radio input.
      if (
        e.type === "click" &&
        isInput(target) &&
        (target.type === "checkbox" || target.type === "radio") &&
        rawMouseDownTarget != null &&
        rawMouseDownTarget !== target
      ) {
        const parentLabel = rawMouseDownTarget.closest("label")
        if (
          parentLabel != null &&
          (parentLabel.contains(target) ||
            parentLabel.htmlFor === (target as HTMLInputElement).id)
        ) {
          return
        }
      }

      let selector = getSelector(target)
      let label = getLabel(target as Element)
      if (isEmpty(selector)) {
        const targetAtPoint = document.elementFromPoint(e.x, e.y)
        selector = getSelector(targetAtPoint)
        if (isEmpty(selector)) return
        label = getLabel(targetAtPoint as Element)
      }

      const stepId = generateRandomID()
      if (e.detail === 2) {
        return func.doubleClick(selector, label, stepId)
      }
      if (e.detail === 3) {
        return func.tripleClick(selector, label, stepId)
      }

      Ipc.send<PageActionStep>(ServiceWorkerCommand.addPageAction, {
        id: stepId,
        timestamp: getTimeStamp(),
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.click,
          label,
          selector,
          selectorType: SelectorType.css,
        } as PageAction.Click,
      })
    },
    doubleClick(selector: string, label: string, id: string) {
      Ipc.send<PageActionStep>(ServiceWorkerCommand.addPageAction, {
        id,
        timestamp: getTimeStamp(),
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.doubleClick,
          label,
          selector,
          selectorType: SelectorType.css,
        } as PageAction.Click,
      })
    },
    tripleClick(selector: string, label: string, id: string) {
      Ipc.send<PageActionStep>(ServiceWorkerCommand.addPageAction, {
        id,
        timestamp: getTimeStamp(),
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.tripleClick,
          label,
          selector,
          selectorType: SelectorType.css,
        } as PageAction.Click,
      })
    },
    async keyboard(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      if (isPopup(target)) return
      if (!isTargetKey(e)) return
      if (isInputting(target)) {
        // Ignore input and textarea events
        if (!["Tab", "Enter"].includes(e.key)) return
        // Ignore Enter key during composition session.
        if (e.isComposing) return
      }

      const stepId = generateRandomID()
      const selector = getSelector(e.target as HTMLElement, e.type)
      Ipc.send<PageActionStep>(ServiceWorkerCommand.addPageAction, {
        id: stepId,
        timestamp: getTimeStamp(),
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.keyboard,
          label: getKeyLabel(e),
          key: e.key,
          code: e.code,
          keyCode: e.keyCode,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          metaKey: e.metaKey,
          targetSelector: selector,
          selectorType: SelectorType.css,
        } as PageAction.Keyboard,
      })
    },
    async input(e: Event) {
      if (isPopup(e.target as HTMLElement)) return
      const target = e.target as HTMLElement

      // Skip checkbox/radio - state changes are captured by click events only
      if (
        isInput(target) &&
        (target.type === "checkbox" || target.type === "radio")
      ) {
        return
      }

      let value: string | null = null
      if (isInput(target) || isTextarea(target)) {
        value = target.value
      } else if (target instanceof HTMLSelectElement) {
        value = target.value
      } else if (isEditable(target)) {
        value = target.innerText
      } else if (isTextNode(target)) {
        value = target.nodeValue
      }

      // For input state detection
      lastInputTarget = target

      const stepId = generateRandomID()

      // For contenteditable elements (e.g. Quill), use a locked selector that was
      // computed on the first input event. This prevents selector mismatches
      // caused by WYSIWYG editors mutating class names (e.g. Quill's `ql-blank`)
      // between the empty state and the editing state, which would otherwise
      // make serviceWorker.ts treat consecutive events as different elements and
      // skip combining them into a single step.
      let selector: string
      if (isEditable(target) && target === focusElm) {
        if (!lockedInputSelector) {
          // Compute and lock the selector on the first input event. By this point
          // the DOM has already been updated (e.g. `ql-blank` removed), so the
          // resulting selector is valid for both matching and later replay.
          lockedInputSelector = getSelector(target, e.type)
        }
        selector = lockedInputSelector
      } else {
        selector = getSelector(target, e.type)
      }
      if (value != null) {
        value = convReadableKeysToSymbols(value)
        Ipc.send<PageActionStep>(ServiceWorkerCommand.addPageAction, {
          id: stepId,
          timestamp: getTimeStamp(),
          delayMs: 0,
          skipRenderWait: false,
          param: {
            type: PAGE_ACTION_EVENT.input,
            label: getLabel(target),
            value,
            selector,
            selectorType: SelectorType.css,
          } as PageAction.Input,
        })
      }
    },
    scroll() {
      const target = document.activeElement
      if (isInput(target) || isTextarea(target) || isEditable(target)) {
        // Ignore events from editable elements.
        return
      }
      const x = Math.trunc(window.scrollX)
      const y = Math.trunc(window.scrollY)
      const stepId = generateRandomID()
      if (x < 10 && y < 10) return
      Ipc.send<PageActionStep>(ServiceWorkerCommand.addPageAction, {
        id: stepId,
        timestamp: getTimeStamp(),
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_EVENT.scroll,
          label: `x: ${x}, y: ${y}`,
          x,
          y,
        } as PageAction.Scroll,
      })
    },
  }

  function start(): void {
    const opt = { capture: true, passive: true }
    window.addEventListener("focusin", onFocusIn, opt)
    window.addEventListener("mousedown", func.click, opt)
    window.addEventListener("click", func.click, opt)
    window.addEventListener("keydown", func.keyboard, opt)
    window.addEventListener("input", func.input, opt)
    window.addEventListener("scroll", func.scroll, opt)
  }

  function stop(): void {
    const opt = { capture: true }
    window.removeEventListener("focusin", onFocusIn, opt)
    window.removeEventListener("mousedown", func.click, opt)
    window.removeEventListener("click", func.click, opt)
    window.removeEventListener("keydown", func.keyboard, opt)
    window.removeEventListener("input", func.input, opt)
    window.removeEventListener("scroll", func.scroll, opt)
    // Reset all session state to ensure a clean slate for the next recording session.
    focusElm = null
    focusSelector = null
    lastMouseDownTarget = null
    rawMouseDownTarget = null
    lastInputTarget = null
    lockedInputSelector = null
  }

  return { start, stop }
})()
