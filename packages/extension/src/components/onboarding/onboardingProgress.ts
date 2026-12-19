import { OnboardingStep, StepPhase } from "@/types/onboarding"
import type { OnboardingFlowSteps } from "./onboardingVariantUi"

export type PillState = "done" | "current" | "todo"

export type OnboardingProgress = {
  pills: PillState[]
  current: number
  total: number
}

// Derives the header progress indicator's state from the current step and
// the variant's steps (see OnboardingVariantUi), so no other component needs
// to know the step count or index arithmetic. Returns null for steps outside
// the flow (INTRO/COMPLETE are bookends with no indicator), and for the
// WELCOME phase, which covers the header with its own overlay.
export function getProgress(
  step: OnboardingStep,
  phase: StepPhase,
  steps: OnboardingFlowSteps,
): OnboardingProgress | null {
  if (phase === StepPhase.WELCOME) return null

  const index = steps.indexOf(step)
  if (index === -1) return null

  return {
    pills: steps.map((_, i) =>
      i < index ? "done" : i === index ? "current" : "todo",
    ),
    current: index + 1,
    total: steps.length,
  }
}

// The step after `step` in the variant's flow, or COMPLETE once the flow's
// last step is done. A step outside the flow (INTRO) leads to its first step.
export function getNextStep(
  step: OnboardingStep,
  steps: OnboardingFlowSteps,
): OnboardingStep {
  const index = steps.indexOf(step)
  return steps[index + 1] ?? OnboardingStep.COMPLETE
}

// The Skip button is available on every step except the final one - there's
// nothing left to skip once the user has reached it. It is also withheld
// during the WELCOME phase: the overlay hides it visually, so
// leaving it rendered would only make it reachable by keyboard.
export const showsSkip = (step: OnboardingStep, phase: StepPhase): boolean =>
  step !== OnboardingStep.COMPLETE && phase !== StepPhase.WELCOME
