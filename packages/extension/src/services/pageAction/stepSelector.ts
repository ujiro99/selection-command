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

/**
 * Replace the given XPaths in the steps with the selector of a new step, which
 * points to the same element. This moves the commands saved with XPaths to CSS
 * selectors, and lets the steps on the element be combined.
 */
export const replaceXPaths = (
  steps: PageActionStep[],
  xpaths: string[],
  newParam: PageAction.Parameter,
): PageActionStep[] => {
  const replacement = getStepSelector(newParam)
  if (replacement == null) return steps
  const { selector, selectorType } = replacement
  return steps.map((step) => {
    const current = getStepSelector(step.param)
    if (
      current?.selectorType !== SelectorType.xpath ||
      !xpaths.includes(current.selector)
    ) {
      return step
    }
    const key = "targetSelector" in step.param ? "targetSelector" : "selector"
    return {
      ...step,
      param: {
        ...step.param,
        [key]: selector,
        selectorType,
      } as PageAction.Parameter,
    }
  })
}
