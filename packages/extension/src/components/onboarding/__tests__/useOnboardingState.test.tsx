import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook } from "@testing-library/react"
import { OnboardingStep, StepPhase } from "@/types/onboarding"

const sendOnboardingEvent = vi.fn()
vi.mock("../onboardingAnalytics", () => ({
  sendOnboardingEvent: (...args: unknown[]) => sendOnboardingEvent(...args),
}))

const { useOnboardingState } = await import("../useOnboardingState")

describe("useOnboardingState", () => {
  beforeEach(() => {
    sendOnboardingEvent.mockClear()
  })

  it("UOS-01: opens on the welcome overlay for variant C", () => {
    const { result } = renderHook(() => useOnboardingState("C"))

    expect(result.current.step).toBe(OnboardingStep.SEARCH)
    expect(result.current.phase).toBe(StepPhase.WELCOME)
  })

  it("UOS-02: opens on the welcome overlay for variant G too", () => {
    const { result } = renderHook(() => useOnboardingState("G"))

    expect(result.current.step).toBe(OnboardingStep.SEARCH)
    expect(result.current.phase).toBe(StepPhase.WELCOME)
  })

  it("UOS-03: uses the vignette background for variant C", () => {
    const { result } = renderHook(() => useOnboardingState("C"))

    expect(result.current.ui.background).toBe("vignette")
  })

  it("UOS-04: uses the glow background for variant G", () => {
    const { result } = renderHook(() => useOnboardingState("G"))

    expect(result.current.ui.background).toBe("glow")
  })

  it("UOS-05: differs from variant C only in the background for variant G", () => {
    const c = renderHook(() => useOnboardingState("C")).result.current.ui
    const g = renderHook(() => useOnboardingState("G")).result.current.ui

    expect({ ...g, background: c.background }).toEqual(c)
  })

  it("UOS-08: sends onboarding_welcome_done once, with how the welcome was dismissed", () => {
    const { result } = renderHook(() => useOnboardingState("C"))

    result.current.recordWelcomeDone("click")
    result.current.recordWelcomeDone("auto")

    const calls = sendOnboardingEvent.mock.calls.filter(
      ([name]) => name === "onboarding_welcome_done",
    )
    expect(calls).toEqual([["onboarding_welcome_done", { trigger: "click" }]])
  })

  it("UOS-09: sends onboarding_target_interact once per step", () => {
    const { result } = renderHook(() => useOnboardingState("G"))

    result.current.recordTargetInteract(OnboardingStep.SEARCH)
    result.current.recordTargetInteract(OnboardingStep.SEARCH)
    result.current.recordTargetInteract(OnboardingStep.AI_PROMPT)

    const calls = sendOnboardingEvent.mock.calls.filter(
      ([name]) => name === "onboarding_target_interact",
    )
    expect(calls).toEqual([
      ["onboarding_target_interact", { step: OnboardingStep.SEARCH }],
      ["onboarding_target_interact", { step: OnboardingStep.AI_PROMPT }],
    ])
  })

  it("UOS-10: does not send onboarding_target_interact after the step's first selection", () => {
    const { result } = renderHook(() => useOnboardingState("G"))

    result.current.recordFirstSelection(OnboardingStep.SEARCH)
    result.current.recordTargetInteract(OnboardingStep.SEARCH)

    const calls = sendOnboardingEvent.mock.calls.filter(
      ([name]) => name === "onboarding_target_interact",
    )
    expect(calls).toEqual([])
  })
})
