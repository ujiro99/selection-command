import { isDebug, SelectorType } from "@/const"
import { isEmpty } from "@/lib/utils"
import { findAiServiceByUrl } from "@/services/aiPrompt"
import { isTextControl } from "@/services/dom"
import { queryElements } from "./queryElement"
import { checkClickable } from "./elementWait"

/**
 * Timing diagnostics for AI prompt execution, in development builds only.
 *
 * Used to measure how the AI service's page behaves around the submit (e.g.
 * how long ChatGPT takes to auto-submit a prompt from the query URL), so the
 * waits of the AI prompt steps can be based on real numbers. Timestamps are
 * performance.now(), i.e. milliseconds since this page started navigating.
 * The prompt text itself is never logged, only whether the input has text.
 */

const PROBE_DURATION_MS = 20_000
const PROBE_INTERVAL_MS = 20

let probing = false

export function logAiPromptTiming(...args: unknown[]) {
  if (!isDebug || !probing) return
  console.info(`[AiPromptTiming] ${Math.round(performance.now())}ms`, ...args)
}

const describe = (el: HTMLElement): string => {
  const attrs = ["data-testid", "aria-label", "data-action", "id"]
    .map((name) => {
      const value = el.getAttribute(name)
      return value ? `${name}="${value}"` : null
    })
    .filter((attr) => attr != null)
  return `<${el.tagName.toLowerCase()} ${attrs.join(" ")}>`
}

const textOf = (el: HTMLElement): string =>
  isTextControl(el) ? el.value : (el.textContent ?? "")

/**
 * Watch the AI service's input and submit button on this page and log every
 * change: when the prompt appears in the input, when the submit button
 * becomes clickable, and when the input is emptied again (i.e. sent).
 */
export async function startAiPromptProbe(): Promise<void> {
  if (!isDebug || probing) return
  const service = await findAiServiceByUrl(location.href)
  if (!service) return
  probing = true

  const inputSelector = service.inputSelectors.join(", ")
  const submitSelector = service.submitSelectors.join(", ")
  const autoSubmitWhen = (service.autoSubmitWhen ?? []).join(", ")
  let hadText: boolean | null = null
  let hadAutoSubmitSign: boolean | null = null
  let lastClickable: HTMLElement | null | undefined = undefined

  logAiPromptTiming("probe start", service.id)

  const tick = () => {
    const hasText = queryElements(inputSelector, SelectorType.css).some(
      (el) => !isEmpty(textOf(el).trim()),
    )
    if (hasText !== hadText) {
      logAiPromptTiming(hasText ? "input: has text" : "input: empty")
      hadText = hasText
    }

    if (autoSubmitWhen) {
      const hasSign = queryElements(autoSubmitWhen, SelectorType.css).length > 0
      if (hasSign !== hadAutoSubmitSign) {
        logAiPromptTiming(
          hasSign ? "autoSubmitWhen: matched" : "autoSubmitWhen: not matched",
        )
        hadAutoSubmitSign = hasSign
      }
    }

    const clickable =
      queryElements(submitSelector, SelectorType.css).find(
        (el) => checkClickable(el).length === 0,
      ) ?? null
    if (clickable !== lastClickable) {
      logAiPromptTiming(
        clickable
          ? `submit: clickable ${describe(clickable)}`
          : "submit: not clickable",
      )
      lastClickable = clickable
    }
  }

  tick()
  const interval = setInterval(tick, PROBE_INTERVAL_MS)
  setTimeout(() => {
    clearInterval(interval)
    logAiPromptTiming("probe end")
    probing = false
  }, PROBE_DURATION_MS)
}
