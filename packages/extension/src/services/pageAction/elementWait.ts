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

// Polls `check` until it returns a value other than null: once right away,
// then on every tick of `poll`. Resolves null once `timeout` has passed, and
// rejects with the error's string form when `check` throws (e.g. an invalid
// selector, which would throw on every tick).
function pollUntil<T>(
  check: () => T | null,
  timeout: number,
  poll: PollOptions = FOREGROUND_TAB_POLL,
): Promise<T | null> {
  const startTime = Date.now()
  return new Promise((resolve, reject) => {
    const tick = () => {
      try {
        const value = check()
        if (value != null) {
          clearInterval(interval)
          resolve(value)
          return
        }
      } catch (e) {
        clearInterval(interval)
        reject(String(e))
        return
      }
      if (Date.now() - startTime > timeout) {
        clearInterval(interval)
        resolve(null)
      }
    }
    const interval = setInterval(
      () => (poll.useAnimationFrame ? requestAnimationFrame(tick) : tick()),
      poll.intervalMs,
    )
    tick()
  })
}

export function waitForElement(
  selector: string,
  selectorType: SelectorType,
  timeout: number = TIMEOUT,
): Promise<HTMLElement | null> {
  return pollUntil(() => queryElement(selector, selectorType), timeout)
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

export function getElementText(element: HTMLElement): string {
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
  let lastElement = null as HTMLElement | null
  const element = await pollUntil(
    () => {
      // Check every match, not only the first: a selector list may also
      // match an element that is hidden for now (e.g. Claude hides its voice
      // mode button, matched by the submit selectors, once a prompt is typed).
      const candidates = queryElements(selector, selectorType)
      if (candidates.length > 0) lastElement = candidates[0]
      return candidates.find((c) => evaluateCondition(conditionType, c)) ?? null
    },
    timeout,
    poll,
  )
  if (element) return { satisfied: true, element, reasons: [] }

  const reasons = lastElement
    ? checkClickable(lastElement)
    : ["element-not-found"]
  if (conditionType === PAGE_ACTION_CONDITION_TYPE.clickable) {
    console.warn(
      `waitForCondition timed out. Failing conditions: [${reasons.join(", ") || "unknown"}]`,
      lastElement,
    )
  }
  return { satisfied: false, element: null, reasons }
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

// Whether a skip condition holds, checked on the first match of its selector.
// With `waitMs` it is checked again until it holds or the time is up, and
// with `waitWhen` that wait only happens while an element matching
// `waitWhen` is on the page.
async function skipConditionHolds(
  condition: PageAction.ClickCondition,
  poll: PollOptions,
): Promise<boolean> {
  const { conditionType, selector, selectorType, waitMs, waitWhen } = condition
  const holds = () =>
    evaluateCondition(conditionType, queryElement(selector, selectorType))
  if (holds()) return true
  if (!waitMs || (waitWhen && !queryElement(waitWhen, selectorType))) {
    return false
  }
  return (await pollUntil(() => holds() || null, waitMs, poll)) === true
}

// Resolves the element a PageAction.Click should click, after everything it
// waits for: its condition, then `waitClickableMs`. Shared by the foreground
// and background-tab dispatchers, which pass their own `lookup` (used when
// the waits did not already find the target) and polling strategy.
// `skip: true` means the click should be skipped entirely; a defined `error`
// means it should be treated as failed; a null `element` means not found.
export async function resolveClickTarget(
  param: PageAction.Click,
  lookup: () => Promise<HTMLElement | null>,
  poll: PollOptions = FOREGROUND_TAB_POLL,
): Promise<{ skip: boolean; error?: string; element: HTMLElement | null }> {
  const { condition, waitClickableMs, selector, selectorType, label } = param
  let target: HTMLElement | null = null

  if (condition?.actionType === PAGE_ACTION_CONDITION_ACTION.skip) {
    if (await skipConditionHolds(condition, poll)) {
      return { skip: true, element: null }
    }
  } else if (condition) {
    const { error, element } = await resolveWaitUntilCondition(
      condition.conditionType,
      condition.selector,
      condition.selectorType,
      label,
      condition.timeout,
      poll,
    )
    if (error) return { skip: false, error, element: null }
    // The condition checks every match of its selector, while lookup() takes
    // the first match, which may be hidden. So when the condition watches the
    // click's own target, click the match that satisfied it.
    if (
      element?.isConnected &&
      condition.selector === selector &&
      condition.selectorType === selectorType
    ) {
      target = element
    }
  }

  if (target == null && waitClickableMs) {
    const { error, element } = await resolveWaitUntilCondition(
      PAGE_ACTION_CONDITION_TYPE.clickable,
      selector,
      selectorType,
      label,
      waitClickableMs,
      poll,
    )
    if (error) return { skip: false, error, element: null }
    target = element
  }

  return { skip: false, element: target ?? (await lookup()) }
}
