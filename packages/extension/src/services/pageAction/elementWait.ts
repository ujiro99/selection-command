import { isEmpty } from "@/lib/utils"
import {
  SelectorType,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
  PAGE_ACTION_TIMEOUT as TIMEOUT,
} from "@/const"
import { queryElement, queryElements } from "./queryElement"
import type { PageAction } from "./pageActionTypes"

// Polling strategy for the wait loops below. Foreground tabs pair setInterval
// with requestAnimationFrame for smoother, render-synced checks; background
// tabs can't rely on rAF (it's throttled/paused for inactive tabs), so they
// poll on a plain, longer-interval setInterval instead.
export type PollOptions = {
  intervalMs: number
  useAnimationFrame: boolean
}

const FOREGROUND_TAB_POLL: PollOptions = {
  intervalMs: 50,
  useAnimationFrame: true,
}
export const BACKGROUND_TAB_POLL: PollOptions = {
  intervalMs: 100,
  useAnimationFrame: false,
}

export async function waitForElement(
  selector: string,
  selectorType: SelectorType,
  timeout: number = TIMEOUT,
): Promise<HTMLElement | null> {
  // Return at once when the element is already there, instead of paying for
  // the first polling interval.
  let found: HTMLElement | null
  try {
    found = queryElement(selector, selectorType)
  } catch (e) {
    // Reject with the same string form as the polling loop below.
    throw String(e)
  }
  if (found) return found

  const startTime = Date.now()
  return new Promise((resolve, reject) => {
    const interval = setInterval(() => {
      requestAnimationFrame(() => {
        if (Date.now() - startTime > timeout) {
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
      })
    }, 50)
  })
}

function isVisible(element: HTMLElement): boolean {
  const visible =
    typeof element.checkVisibility === "function"
      ? element.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      : (() => {
          const cs = getComputedStyle(element)
          return (
            cs.display !== "none" &&
            cs.visibility !== "hidden" &&
            cs.opacity !== "0"
          )
        })()
  if (!visible) return false
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

// Exported so background-tab dispatch (which can't rely on requestAnimationFrame
// polling) can build the same reasons/messages via its own setInterval-based wait.
export function checkClickable(element: HTMLElement): string[] {
  const reasons: string[] = []
  if ("disabled" in element && (element as HTMLButtonElement).disabled)
    reasons.push("disabled")
  if (element.getAttribute("aria-disabled") === "true")
    reasons.push("aria-disabled")
  if (!isVisible(element)) reasons.push("not-visible")
  if (getComputedStyle(element).pointerEvents === "none")
    reasons.push("pointer-events-none")
  return reasons
}

function getElementText(element: HTMLElement): string {
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    return element.value
  }
  return element.textContent ?? ""
}

// Evaluates a PageAction.ClickCondition's conditionType against the current
// state of a (possibly null) element. Used both for a one-shot check (skip)
// and as the predicate polled by waitForCondition (waitUntil).
export function evaluateCondition(
  conditionType: PAGE_ACTION_CONDITION_TYPE,
  element: HTMLElement | null,
): boolean {
  console.debug(`Evaluating condition ${conditionType} for element`, element)
  switch (conditionType) {
    case PAGE_ACTION_CONDITION_TYPE.empty:
      return element == null || isEmpty(getElementText(element))
    case PAGE_ACTION_CONDITION_TYPE.visible:
      return element != null && isVisible(element)
    case PAGE_ACTION_CONDITION_TYPE.clickable:
      return element != null && checkClickable(element).length === 0
  }
}

type ConditionResult = {
  satisfied: boolean
  element: HTMLElement | null
  reasons: string[]
}

export async function waitForCondition(
  conditionType: PAGE_ACTION_CONDITION_TYPE,
  selector: string,
  selectorType: SelectorType,
  timeout: number = TIMEOUT,
  poll: PollOptions = FOREGROUND_TAB_POLL,
): Promise<ConditionResult> {
  const startTime = Date.now()
  return new Promise((resolve, reject) => {
    let lastElement: HTMLElement | null = null
    const check = () => {
      try {
        checkOnce()
      } catch (e) {
        // An invalid selector throws on every poll: stop polling and reject
        // with the same string form as waitForElement.
        clearInterval(interval)
        reject(String(e))
      }
    }
    const checkOnce = () => {
      if (Date.now() - startTime > timeout) {
        clearInterval(interval)
        const reasons = lastElement
          ? checkClickable(lastElement)
          : ["element-not-found"]
        if (conditionType === PAGE_ACTION_CONDITION_TYPE.clickable) {
          console.warn(
            `waitForCondition timed out. Failing conditions: [${reasons.join(", ") || "unknown"}]`,
            lastElement,
          )
        }
        resolve({ satisfied: false, element: null, reasons })
        return
      }
      // Check every match, not only the first: a selector list may also
      // match an element that is hidden for now (e.g. Claude hides its voice
      // mode button, matched by the submit selectors, once a prompt is typed).
      const candidates = queryElements(selector, selectorType)
      if (candidates.length > 0) lastElement = candidates[0]
      const element = candidates.find((c) =>
        evaluateCondition(conditionType, c),
      )
      if (element) {
        clearInterval(interval)
        resolve({ satisfied: true, element, reasons: [] })
      }
    }
    const interval = setInterval(
      () => (poll.useAnimationFrame ? requestAnimationFrame(check) : check()),
      poll.intervalMs,
    )
    // Check once right away, so a condition that already holds does not wait
    // for the first polling interval.
    check()
  })
}

// Builds a diagnosable failure message: "not found" when the element never
// appeared, or the specific unmet conditions (disabled, not-visible, ...)
// when it appeared but never became clickable within the timeout.
export function clickFailureMessage(label: string, reasons: string[]): string {
  if (reasons.length === 0 || reasons.includes("element-not-found")) {
    return `Element not found: ${label}`
  }
  return `Element not clickable (${reasons.join(", ")}): ${label}`
}

// Resolves a waitUntil click condition. Only a `clickable` condition that
// never gets satisfied is treated as a real failure (mirrors the old
// waitForClickable behavior); other condition types are best-effort here,
// since the caller proceeds to click regardless of the outcome.
// `element` is the match that satisfied the condition, if any.
export async function resolveWaitUntilCondition(
  conditionType: PAGE_ACTION_CONDITION_TYPE,
  selector: string,
  selectorType: SelectorType,
  label: string,
  timeout?: number,
  poll: PollOptions = FOREGROUND_TAB_POLL,
): Promise<{ error?: string; element: HTMLElement | null }> {
  const { satisfied, element, reasons } = await waitForCondition(
    conditionType,
    selector,
    selectorType,
    timeout,
    poll,
  )
  if (!satisfied && conditionType === PAGE_ACTION_CONDITION_TYPE.clickable) {
    return { error: clickFailureMessage(label, reasons), element: null }
  }
  return { element: satisfied ? element : null }
}

// Resolves a PageAction.Click's condition, shared by the foreground and
// background-tab dispatchers (they only differ in polling strategy, via `poll`).
// `skip: true` means the click should be skipped entirely; a defined `error`
// means the click should be treated as failed. `element` is the element that
// satisfied a waitUntil condition, if any.
export async function resolveClickCondition(
  condition: PageAction.ClickCondition,
  label: string,
  poll: PollOptions = FOREGROUND_TAB_POLL,
): Promise<{ skip: boolean; error?: string; element?: HTMLElement | null }> {
  const { actionType, conditionType, selector, selectorType, timeout } =
    condition
  if (actionType === PAGE_ACTION_CONDITION_ACTION.skip) {
    return { skip: await resolveSkipCondition(condition, poll) }
  }
  const { error, element } = await resolveWaitUntilCondition(
    conditionType,
    selector,
    selectorType,
    label,
    timeout,
    poll,
  )
  return { skip: false, error, element }
}

// Whether a skip condition holds. It is checked on the first match of the
// selector, as the condition has always been. With `waitMs` it is checked
// again until it holds or the time is up, and with `waitWhen` that wait only
// happens while an element matching `waitWhen` is on the page.
async function resolveSkipCondition(
  condition: PageAction.ClickCondition,
  poll: PollOptions,
): Promise<boolean> {
  const { conditionType, selector, selectorType, waitMs, waitWhen } = condition
  const holds = () =>
    evaluateCondition(conditionType, queryElement(selector, selectorType))
  if (holds()) return true
  if (!waitMs) return false
  if (waitWhen && !queryElement(waitWhen, selectorType)) return false

  const startTime = Date.now()
  return new Promise((resolve) => {
    const check = () => {
      if (holds()) {
        clearInterval(interval)
        resolve(true)
      } else if (Date.now() - startTime > waitMs) {
        clearInterval(interval)
        resolve(false)
      }
    }
    const interval = setInterval(
      () => (poll.useAnimationFrame ? requestAnimationFrame(check) : check()),
      poll.intervalMs,
    )
  })
}

// Whether a PageAction.Click waits for anything before clicking. Without
// waits, callers skip resolveClickTarget() so a plain click looks its target
// up at once.
export const hasClickWaits = (param: PageAction.Click): boolean =>
  param.condition != null || !!param.waitClickableMs

// Resolves everything a PageAction.Click waits for before clicking: its
// condition, then `waitClickableMs`. Shared by the foreground and
// background-tab dispatchers. `skip: true` means the click should be skipped
// entirely; a defined `error` means the click should be treated as failed.
// `element` is the match to click when the waits already found one;
// otherwise the caller looks the target up itself.
export async function resolveClickTarget(
  param: PageAction.Click,
  poll: PollOptions = FOREGROUND_TAB_POLL,
): Promise<{ skip: boolean; error?: string; element: HTMLElement | null }> {
  let target: HTMLElement | null = null
  if (param.condition) {
    const { skip, error, element } = await resolveClickCondition(
      param.condition,
      param.label,
      poll,
    )
    if (skip || error) return { skip, error, element: null }
    target = conditionTarget(param, element)
  }
  if (target == null && param.waitClickableMs) {
    const { error, element } = await resolveWaitUntilCondition(
      PAGE_ACTION_CONDITION_TYPE.clickable,
      param.selector,
      param.selectorType,
      param.label,
      param.waitClickableMs,
      poll,
    )
    if (error) return { skip: false, error, element: null }
    target = element
  }
  return { skip: false, element: target }
}

// The element a click should target when its waitUntil condition already
// found one: the condition checks every match of the selector, while a plain
// lookup returns the first match, which may be a hidden element. Only used
// when the condition watches the click's own target, and the element is
// still in the page.
export function conditionTarget(
  param: PageAction.Click,
  element: HTMLElement | null | undefined,
): HTMLElement | null {
  const { condition } = param
  if (!element || !element.isConnected || !condition) return null
  if (
    condition.selector !== param.selector ||
    condition.selectorType !== param.selectorType
  ) {
    return null
  }
  return element
}
