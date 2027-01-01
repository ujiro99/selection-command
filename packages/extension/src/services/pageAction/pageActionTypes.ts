import {
  SelectorType,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
} from "@/const"
import type { UserVariable } from "@/types"

export namespace PageAction {
  export type Parameter =
    Start | End | Navigate | Click | Input | FilePaste | Keyboard | Scroll

  export type Start = {
    type: PAGE_ACTION_CONTROL.start
    label: string
    url?: string
    mode?: "pageAction" | "aiPrompt"
  }

  export type End = {
    type: PAGE_ACTION_CONTROL.end
    label: string
  }

  export type Navigate = {
    type: PAGE_ACTION_CONTROL.navigate
    label: string
    url: string
  }

  export type ClickCondition = {
    actionType: PAGE_ACTION_CONDITION_ACTION
    conditionType: PAGE_ACTION_CONDITION_TYPE
    selector: string
    selectorType: SelectorType
    // For actionType=waitUntil, and for a skip condition with waitWhen;
    // controls how long to poll before giving up. Set by the caller so all timing values (this and
    // step delayMs) are controlled centrally at the call site.
    timeout?: number
    // Only meaningful for actionType=skip: when the condition doesn't hold
    // at first, keep checking for up to this long and skip as soon as it
    // does (e.g. wait for the service's own auto-submit to empty the input).
    waitMs?: number
    // Only meaningful with waitMs: the condition is trusted only once an
    // element matching this selector (same selectorType) is on the page.
    // Until then, wait up to `timeout` for it to appear or for the condition
    // to stop holding (see skipConditionHolds in elementWait.ts).
    waitWhen?: string
  }

  export type Click = {
    type:
      | PAGE_ACTION_EVENT.click
      | PAGE_ACTION_EVENT.doubleClick
      | PAGE_ACTION_EVENT.tripleClick
    label: string
    selector: string
    selectorType: SelectorType
    condition?: ClickCondition
    // When set, wait up to this long for a match of `selector` to become
    // clickable and click that match, after the condition decided not to
    // skip. Failing to become clickable fails the click.
    waitClickableMs?: number
  }

  export type Input = {
    type: PAGE_ACTION_EVENT.input
    label: string
    selector: string
    selectorType: SelectorType
    value: string
    /**
     * Clear the text already in the element before inputting.
     * Internal flag set at run time on the first input step (by aiPrompt and
     * withClearBeforeFirstInput); intentionally not exposed in the page
     * action editor UI.
     */
    clearBefore?: boolean
    /**
     * Best-effort variant of `clearBefore`: clears only text left in the
     * input and never fails. When the element takes a chosen value (select,
     * date, ...), the clear is deferred to the next input step.
     * Internal flag set at run time by withClearBeforeFirstInput.
     */
    clearBeforeIfPossible?: boolean
  }

  export type InputExec = Input & {
    srcUrl: string
    selectedText: string
    clipboardText: string
    userVariables?: UserVariable[]
    pageHtml?: string
    selectionHtml?: string
  }

  export type Keyboard = {
    type: PAGE_ACTION_EVENT.keyboard
    label: string
    key: string
    code: string
    keyCode: number
    shiftKey: boolean
    ctrlKey: boolean
    altKey: boolean
    metaKey: boolean
    targetSelector: string
    selectorType: SelectorType
  }

  /**
   * Explicitly typed binary image input supplied at runtime (never persisted
   * inside string-based user variables or written to the system clipboard).
   */
  export type RuntimeImageInput = {
    dataUrl: string
    fileName: string
    fileType: string
  }

  export type FilePaste = {
    type: PAGE_ACTION_EVENT.filePaste
    label: string
    selector: string
    selectorType: SelectorType
    value: string
    fileName: string
    fileType: string
  }

  export type FilePasteExec = FilePaste & {
    pageHtml?: string
    selectionHtml?: string
    capturedImage?: RuntimeImageInput
  }

  export type Scroll = {
    type: PAGE_ACTION_EVENT.scroll
    label: string
    x: number
    y: number
  }
}

/** Extra outcome of an action, reported back to the runner. */
export type ActionDetail = {
  /** The input could not take the clear; apply it to the next input step. */
  clearDeferred?: boolean
}

export type ActionReturn = Promise<[boolean, string?, ActionDetail?]>
