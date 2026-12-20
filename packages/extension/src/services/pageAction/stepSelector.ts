import { SelectorType } from "@/const"
import type { PageAction } from "@/services/pageAction"
import type { PageActionStep } from "@/types"

type StepSelector = { selector: string; selectorType: SelectorType }

/** The selector of a step, or null if the step has no target element. */
export const getStepSelector = (
  param: PageAction.Parameter,
): StepSelector | null => {
  if ("targetSelector" in param) {
    return { selector: param.targetSelector, selectorType: param.selectorType }
  }
  if ("selector" in param) {
    return { selector: param.selector, selectorType: param.selectorType }
  }
  return null
}

/** The XPaths used by the steps, without duplicates. */
export const getXPaths = (steps: PageActionStep[]): string[] => {
  const selectors = steps.map((step) => getStepSelector(step.param))
  return [
    ...new Set(
      selectors
        .filter((s) => s != null)
        .filter((s) => s.selectorType === SelectorType.xpath)
        .map((s) => s.selector),
    ),
  ]
}
