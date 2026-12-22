import { generateSelector } from "@/lib/generateSelector"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { PageAction, convReadableKeysToSymbols } from "@/services/pageAction"
import {
  isSvgElement,
  isInput,
  isTextarea,
  isEditable,
  getEditingHost,
  getElementByXPath,
  isValidXPath,
  type XPath,
} from "@/services/dom"
import { PAGE_ACTION_EVENT, SelectorType } from "@/const"
import { getXPaths } from "@/services/pageAction/stepSelector"
import type { PageActionStep, RecordedPageActionStep } from "@/types"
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
let lastMouseDownTarget: HTMLElement | null = null
let rawMouseDownTarget: HTMLElement | null = null
let lastInputTarget: HTMLElement | null = null

/**
 * Selector locked at the time of the first `input` event on a contenteditable
 * element (e.g. Quill editor). Some WYSIWYG editors mutate the element's
 * class names or the elements around it while editing. generateSelector skips
 * the class names known to change (e.g. Quill's `ql-blank`), but not every
 * such change, so consecutive `input` events on the very same DOM element can
 * still produce different selectors, which prevents serviceWorker.ts from
 * recognising them as the same element and combining them into a single step.
 *
 * To solve this we generate the selector once (on the first `input` event,
 * after the DOM has already been updated) and reuse it for every subsequent
 * event on the same focused element. The lock is cleared whenever focus moves
 * to a different element so that unrelated editable elements get their own
 * fresh selector.
 */
let lockedInputSelector: string | null = null

/**
 * Valid XPaths of the steps recorded so far. New steps have CSS selectors, so
 * these come from commands saved by versions that recorded XPaths.
 */
let recordedXPaths: XPath[] = []

/**
 * Send a step to the service worker, with the recorded XPaths that point to
 * the same element.
 * @param {PageAction.Parameter} param - The parameter of the step.
 * @param {Element} element - The element the step is recorded on, if any.
 */
const addStep = (param: PageAction.Parameter, element?: Element): void => {
  const sameXPaths = element
    ? recordedXPaths.filter((xpath) => getElementByXPath(xpath) === element)
    : []
  const step: PageActionStep = {
    id: generateRandomID(),
    timestamp: getTimeStamp(),
    delayMs: 0,
    skipRenderWait: false,
    param,
  }
  Ipc.send<RecordedPageActionStep>(
    ServiceWorkerCommand.addPageAction,
    sameXPaths.length > 0 ? { ...step, sameXPaths } : step,
  )
}

/**
 * The element to record an event on. An event inside editable content is
 * recorded on its editing host: the paragraphs and placeholders inside are
 * rebuilt by the editor as the text changes, so a selector for them stops
 * working (e.g. ChatGPT's `p.placeholder`, which loses the class once text
 * is entered), and clearing them before an input leaves the rest of the
 * text. Inserting a variable from the InputPopup dispatches the input event
 * from the node at the caret, not from the editing host.
 * A form field keeps its own value even in editable content (e.g. a form in
 * design mode), so it is recorded as is.
 */
const recordTarget = (target: HTMLElement): HTMLElement =>
  isInput(target) || isTextarea(target) || target instanceof HTMLSelectElement
    ? target
    : (getEditingHost(target) ?? target)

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
  }

  const func: EventsFunctions = {
    async click(e: MouseEvent) {
      const rawTarget = e.target as HTMLElement
      // Track raw mousedown target for label-triggered click detection
      if (e.type === "mousedown") {
        rawMouseDownTarget = rawTarget
      }

      // A click inside an editor is a click on the editor itself, the same
      // element as its input steps (see recordTarget).
      const target = recordTarget(rawTarget)

      // Ignore click events that are triggered by mouse down event.
      if (lastMouseDownTarget === target && e.type === "click") {
        lastMouseDownTarget = null
        return
      } else {
        // Update the last mouse down target
        lastMouseDownTarget = target
      }

      if (isPopup(rawTarget)) return
      if (e.button !== 0) return // left click only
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

      // There is no selector for the root element, which gets the clicks on
      // the scrollbar and the blank area of the page.
      const selector = generateSelector(target)
      if (isEmpty(selector)) return

      const type =
        e.detail === 2
          ? PAGE_ACTION_EVENT.doubleClick
          : e.detail === 3
            ? PAGE_ACTION_EVENT.tripleClick
            : PAGE_ACTION_EVENT.click
      addStep(
        {
          type,
          label: getLabel(target),
          selector,
          selectorType: SelectorType.css,
        } as PageAction.Click,
        target,
      )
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

      const selector = generateSelector(target)
      // A step without a selector can never be replayed
      if (isEmpty(selector)) return
      addStep(
        {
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
        target,
      )
    },
    async input(e: Event) {
      if (isPopup(e.target as HTMLElement)) return
      const target = recordTarget(e.target as HTMLElement)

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
      }

      // For input state detection
      lastInputTarget = target

      // For contenteditable elements, keep using the selector generated on the
      // first input event (see lockedInputSelector).
      let selector: string
      if (isEditable(target) && target === focusElm) {
        if (!lockedInputSelector) {
          lockedInputSelector = generateSelector(target)
        }
        selector = lockedInputSelector
      } else {
        selector = generateSelector(target)
      }
      if (value != null && !isEmpty(selector)) {
        addStep(
          {
            type: PAGE_ACTION_EVENT.input,
            label: getLabel(target),
            value: convReadableKeysToSymbols(value),
            selector,
            selectorType: SelectorType.css,
          } as PageAction.Input,
          target,
        )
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
      if (x < 10 && y < 10) return
      addStep({
        type: PAGE_ACTION_EVENT.scroll,
        label: `x: ${x}, y: ${y}`,
        x,
        y,
      } as PageAction.Scroll)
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
    lastMouseDownTarget = null
    rawMouseDownTarget = null
    lastInputTarget = null
    lockedInputSelector = null
  }

  /** Tell the steps recorded so far, including those of a saved command. */
  function setSteps(steps: PageActionStep[]): void {
    recordedXPaths = getXPaths(steps).filter(isValidXPath)
  }

  return { start, stop, setSteps }
})()
