import { SelectorType } from "@/const"
import { unique } from "@/lib/utils"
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
export const getXPaths = (steps: PageActionStep[]): string[] =>
  unique(
    steps.flatMap((step) => {
      const target = getStepSelector(step.param)
      return target?.selectorType === SelectorType.xpath
        ? [target.selector]
        : []
    }),
  )
