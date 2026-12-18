import { describe, it, expect, vi, beforeEach } from "vitest"
import { OnboardingStep } from "@/types/onboarding"
import { SCREEN } from "@/const"
import {
  ONBOARDING_EXPERIMENT_ID,
  overrideOnboardingAssignment,
  resetOnboardingAssignmentCache,
} from "@/services/experiments"

const sendEvent = vi.fn()
const unloadSend = vi.fn()
const prepareUnloadEventSender = vi.fn(async () => unloadSend)
vi.mock("@/services/analytics", async () => {
  const actual = await vi.importActual("@/services/analytics")
  return {
    ...actual,
    sendEvent: (...args: unknown[]) => sendEvent(...args),
    prepareUnloadEventSender: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (prepareUnloadEventSender as any)(...args),
  }
})

const { sendOnboardingEvent, prepareOnboardingUnloadSender, UNKNOWN_VARIANT } =
  await import("../onboardingAnalytics")
const { ANALYTICS_EVENTS } = await import("@/services/analytics")

describe("sendOnboardingEvent", () => {
  beforeEach(() => {
    sendEvent.mockClear()
    resetOnboardingAssignmentCache()
  })

  it("normalizes a numeric OnboardingStep param to its stable string label", () => {
    sendOnboardingEvent(ANALYTICS_EVENTS.ONBOARDING_VALUE_REACHED, {
      step: OnboardingStep.AI_PROMPT,
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ONBOARDING_VALUE_REACHED,
      {
        step: "ai_prompt",
        experiment_id: ONBOARDING_EXPERIMENT_ID,
        variant: UNKNOWN_VARIANT,
      },
      SCREEN.ONBOARDING,
    )
  })

  it("leaves params without a step field untouched", () => {
    sendOnboardingEvent(ANALYTICS_EVENTS.ONBOARDING_START, {
      locale: "en",
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ONBOARDING_START,
      {
        locale: "en",
        experiment_id: ONBOARDING_EXPERIMENT_ID,
        variant: UNKNOWN_VARIANT,
      },
      SCREEN.ONBOARDING,
    )
  })

  it("tags the event with the experiment id and the assigned A/B variant", () => {
    overrideOnboardingAssignment("G")

    sendOnboardingEvent(ANALYTICS_EVENTS.ONBOARDING_SKIP, {
      step: OnboardingStep.SEARCH,
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ONBOARDING_SKIP,
      { step: "search", experiment_id: "onboarding_v7", variant: "G" },
      SCREEN.ONBOARDING,
    )
  })

  it("falls back to the unknown variant when no assignment is resolved yet", () => {
    sendOnboardingEvent(ANALYTICS_EVENTS.ONBOARDING_COMPLETE, {
      completion_time_sec: 12.3,
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ONBOARDING_COMPLETE,
      {
        completion_time_sec: 12.3,
        experiment_id: ONBOARDING_EXPERIMENT_ID,
        variant: "unknown",
      },
      SCREEN.ONBOARDING,
    )
  })
})

describe("prepareOnboardingUnloadSender", () => {
  beforeEach(() => {
    unloadSend.mockClear()
    resetOnboardingAssignmentCache()
  })

  it("sends on the onboarding screen with the same params as sendOnboardingEvent", async () => {
    overrideOnboardingAssignment("G")
    const { signal } = new AbortController()
    const send = await prepareOnboardingUnloadSender(signal)

    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, { step: OnboardingStep.SEARCH })

    expect(prepareUnloadEventSender).toHaveBeenCalledWith(
      SCREEN.ONBOARDING,
      signal,
    )
    expect(unloadSend).toHaveBeenCalledWith(ANALYTICS_EVENTS.ONBOARDING_LEAVE, {
      step: "search",
      experiment_id: ONBOARDING_EXPERIMENT_ID,
      variant: "G",
    })
  })
})
