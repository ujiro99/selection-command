import {
  sendEvent,
  prepareUnloadEventSender,
  ANALYTICS_EVENTS,
} from "@/services/analytics"
import { SCREEN } from "@/const"
import { OnboardingStep } from "@/types/onboarding"
import {
  getOnboardingVariantSync,
  ONBOARDING_EXPERIMENT_ID,
} from "@/services/experiments"

// Stable string labels for GA4's `step` param, so recorded events keep their
// meaning even if OnboardingStep's numeric enum values ever change.
const STEP_LABELS: Record<OnboardingStep, string> = {
  [OnboardingStep.INTRO]: "intro",
  [OnboardingStep.SEARCH]: "search",
  [OnboardingStep.AI_PROMPT]: "ai_prompt",
  [OnboardingStep.LINK_PREVIEW]: "link_preview",
  [OnboardingStep.CUSTOMIZE]: "customize",
  [OnboardingStep.COMPLETE]: "complete",
}

// Reported as the `variant` param when an event somehow fires before the
// A/B assignment has been resolved - those events stay in the funnel but
// can be excluded from the comparison.
export const UNKNOWN_VARIANT = "unknown"

type OnboardingEventName =
  (typeof ANALYTICS_EVENTS)[keyof typeof ANALYTICS_EVENTS]

// Normalizes a `step` param (passed as the OnboardingStep enum) to its
// stable string label, and tags the event with the experiment id and the A/B
// variant so the whole funnel can be compared arm by arm without mixing in
// the arms of an earlier experiment.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toOnboardingParams(params: any) {
  const normalizedParams =
    params.step !== undefined
      ? { ...params, step: STEP_LABELS[params.step as OnboardingStep] }
      : params
  return {
    ...normalizedParams,
    experiment_id: ONBOARDING_EXPERIMENT_ID,
    variant: getOnboardingVariantSync() ?? UNKNOWN_VARIANT,
  }
}

// Thin wrapper so step components never call sendEvent directly - keeps the
// SCREEN.ONBOARDING tag, event names and the params every onboarding_* event
// carries (see toOnboardingParams) centralized in one place.
export function sendOnboardingEvent(
  name: OnboardingEventName,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any = {},
) {
  sendEvent(name, toOnboardingParams(params), SCREEN.ONBOARDING)
}

export type OnboardingUnloadSender = (
  name: OnboardingEventName,
  params?: Record<string, unknown>,
) => void

// Same as sendOnboardingEvent(), but safe to call from a `pagehide` handler:
// the ids are resolved here, ahead of time, so sending does not wait on
// storage while the page is going away (see prepareUnloadEventSender).
export async function prepareOnboardingUnloadSender(
  signal: AbortSignal,
): Promise<OnboardingUnloadSender> {
  const send = await prepareUnloadEventSender(SCREEN.ONBOARDING, signal)
  return (name, params = {}) => send(name, toOnboardingParams(params))
}
