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
  // Finish the page's running animations before each check, see
  // finishStalledAnimations().
  finishAnimations?: boolean
}

const FOREGROUND_TAB_POLL: PollOptions = {
  intervalMs: 50,
  useAnimationFrame: true,
}
export const BACKGROUND_TAB_POLL: PollOptions = {
  intervalMs: 100,
  useAnimationFrame: false,
  finishAnimations: true,
}

// A tab that has never been shown doesn't advance its animation timeline, so
// an animation there stays at its start forever. E.g. Gemini (by a script
// animation) and Claude (by a CSS transition) fade their send button in from
// opacity 0, so it would never become visible to isVisible(). Jump such
// animations to their end, as if the tab had been shown. Infinite ones (e.g.
// a loading glow) have no end and are left as they are.
export function finishStalledAnimations(): void {
  if (!document.hidden || typeof document.getAnimations !== "function") return
  for (const animation of document.getAnimations()) {
    if (animation.playState !== "running") continue
    const endTime = animation.effect?.getComputedTiming().endTime
    if (endTime == null || !Number.isFinite(Number(endTime))) continue
    try {
      animation.finish()
    } catch {
      // Ignore: the page may cancel the animation meanwhile.
    }
  }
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
        if (poll.finishAnimations) finishStalledAnimations()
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
    case PAGE_ACTION_CONDITION_TYPE.notEmpty:
      return element != null && !isEmpty(getElementText(element))
    case PAGE_ACTION_CONDITION_TYPE.visible:
      return element != null && isVisible(element)
    case PAGE_ACTION_CONDITION_TYPE.hidden:
      return element == null || !isVisible(element)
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
  const found = await pollUntil(
    () => {
      // The condition is checked on the first visible match, not the first
      // match: a selector list may also match an element that is hidden for
      // now (e.g. Claude hides its voice mode button, matched by the submit
      // selectors, once a prompt is typed). A visible match that does not
      // satisfy the condition yet is still waited for, instead of falling
      // through to another visible match (e.g. Gemini's mic button while
      // the send button is briefly disabled).
      const candidates = queryElements(selector, selectorType)
      const element = candidates.find(isVisible) ?? candidates[0] ?? null
      lastElement = element
      return evaluateCondition(conditionType, element) ? { element } : null
    },
    timeout,
    poll,
  )
  if (found) return { satisfied: true, element: found.element, reasons: [] }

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

// Failure messages of the condition types that fail the click when they are
// never satisfied; the other types are best-effort, and the click proceeds.
const UNSATISFIED_MESSAGE: Partial<
  Record<
    PAGE_ACTION_CONDITION_TYPE,
    (label: string, reasons: string[]) => string
  >
> = {
  // Mirrors the old waitForClickable behavior.
  [PAGE_ACTION_CONDITION_TYPE.clickable]: clickFailureMessage,
  // Nothing to submit.
  [PAGE_ACTION_CONDITION_TYPE.notEmpty]: (label) =>
    `Element stayed empty: ${label}`,
  // E.g. an attachment still uploading: clicking would send without it.
  [PAGE_ACTION_CONDITION_TYPE.hidden]: (label) =>
    `Element stayed visible: ${label}`,
}

// Resolves a waitUntil click condition, see UNSATISFIED_MESSAGE for which
// types fail when never satisfied.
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
  if (satisfied) return { element }
  const message = UNSATISFIED_MESSAGE[conditionType]
  return { error: message?.(label, reasons), element: null }
}

// Whether a skip condition holds, checked on the first match of its selector.
// With `waitMs` it is checked again until it holds or the time is up.
// With `waitWhen` as well, the page may not be ready when the step runs, so
// the condition is trusted only after `waitWhen` matches: until then it
// waits up to `timeout` for either `waitWhen` to match (then the `waitMs`
// wait starts) or the condition to fail (then the click proceeds at once).
// E.g. ChatGPT's input is empty both before the prompt is filled in and
// after it is auto-submitted, which only happens while logged out.
async function skipConditionHolds(
  condition: PageAction.ClickCondition,
  poll: PollOptions,
): Promise<boolean> {
  const { conditionType, selector, selectorType, waitMs, waitWhen } = condition
  const holds = () =>
    evaluateCondition(conditionType, queryElement(selector, selectorType))
  if (!waitMs) return holds()
  if (!waitWhen) {
    return (
      holds() || (await pollUntil(() => holds() || null, waitMs, poll)) === true
    )
  }

  let waitStart: number | null = null
  const result = await pollUntil<boolean>(
    () => {
      if (waitStart == null && queryElement(waitWhen, selectorType)) {
        waitStart = Date.now()
      }
      const held = holds()
      if (waitStart == null) return held ? null : false
      if (held) return true
      return Date.now() - waitStart > waitMs ? false : null
    },
    skipConditionWaitMs(condition),
    poll,
  )
  // Timed out. Usually the condition held all along, so there is nothing to
  // click; but `waitWhen` may have matched late, cutting the `waitMs` wait
  // short while the condition did not hold. So check it once more.
  return result ?? holds()
}

// The longest a skip condition waits, see skipConditionHolds().
export const skipConditionWaitMs = ({
  waitMs,
  waitWhen,
  timeout,
}: PageAction.ClickCondition): number =>
  !waitMs ? 0 : waitWhen ? (timeout ?? TIMEOUT) + waitMs : waitMs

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
