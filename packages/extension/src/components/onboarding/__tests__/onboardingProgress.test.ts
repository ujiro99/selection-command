import { describe, it, expect } from "vitest"
import { getNextStep, getProgress, showsSkip } from "../onboardingProgress"
import { OnboardingStep, StepPhase } from "@/types/onboarding"

// Variant C's four steps, and variant H's two (see onboardingVariantUi).
const FOUR_STEPS = [
  OnboardingStep.SEARCH,
  OnboardingStep.AI_PROMPT,
  OnboardingStep.LINK_PREVIEW,
  OnboardingStep.CUSTOMIZE,
]
const TWO_STEPS = [OnboardingStep.SEARCH, OnboardingStep.AI_PROMPT]

describe("getProgress", () => {
  it("returns null for the intro bookend", () => {
    expect(
      getProgress(OnboardingStep.INTRO, StepPhase.EXPLAIN, FOUR_STEPS),
    ).toBeNull()
  })

  it("returns null for the complete bookend", () => {
    expect(
      getProgress(OnboardingStep.COMPLETE, StepPhase.EXPLAIN, FOUR_STEPS),
    ).toBeNull()
  })

  it("marks the first tracked step as current with the rest todo", () => {
    expect(
      getProgress(OnboardingStep.SEARCH, StepPhase.EXPLAIN, FOUR_STEPS),
    ).toEqual({
      pills: ["current", "todo", "todo", "todo"],
      current: 1,
      total: 4,
    })
  })

  it("marks earlier steps done and later steps todo", () => {
    expect(
      getProgress(OnboardingStep.LINK_PREVIEW, StepPhase.EXPLAIN, FOUR_STEPS),
    ).toEqual({
      pills: ["done", "done", "current", "todo"],
      current: 3,
      total: 4,
    })
  })

  it("returns null while variant C's welcome overlay is up", () => {
    expect(
      getProgress(OnboardingStep.SEARCH, StepPhase.WELCOME, FOUR_STEPS),
    ).toBeNull()
  })

  it("marks the last tracked step as current with none todo", () => {
    expect(
      getProgress(OnboardingStep.CUSTOMIZE, StepPhase.EXPLAIN, FOUR_STEPS),
    ).toEqual({
      pills: ["done", "done", "done", "current"],
      current: 4,
      total: 4,
    })
  })
})

describe("getProgress for a two-step flow", () => {
  it("counts only the flow's own steps", () => {
    expect(
      getProgress(OnboardingStep.AI_PROMPT, StepPhase.EXPLAIN, TWO_STEPS),
    ).toEqual({ pills: ["done", "current"], current: 2, total: 2 })
  })

  it("returns null for a step the flow leaves out", () => {
    expect(
      getProgress(OnboardingStep.LINK_PREVIEW, StepPhase.EXPLAIN, TWO_STEPS),
    ).toBeNull()
  })
})

describe("getNextStep", () => {
  it("moves to the following step of the flow", () => {
    expect(getNextStep(OnboardingStep.AI_PROMPT, FOUR_STEPS)).toBe(
      OnboardingStep.LINK_PREVIEW,
    )
  })

  it("moves to COMPLETE after the flow's last step", () => {
    expect(getNextStep(OnboardingStep.CUSTOMIZE, FOUR_STEPS)).toBe(
      OnboardingStep.COMPLETE,
    )
    expect(getNextStep(OnboardingStep.AI_PROMPT, TWO_STEPS)).toBe(
      OnboardingStep.COMPLETE,
    )
  })

  it("moves from the intro to the flow's first step", () => {
    expect(getNextStep(OnboardingStep.INTRO, TWO_STEPS)).toBe(
      OnboardingStep.SEARCH,
    )
  })
})

describe("showsSkip", () => {
  it("is false while variant C's welcome overlay is up", () => {
    // The overlay hides the button visually - leaving it rendered would
    // only make it reachable by keyboard.
    expect(showsSkip(OnboardingStep.SEARCH, StepPhase.WELCOME)).toBe(false)
  })

  it("is true for every step except COMPLETE", () => {
    expect(showsSkip(OnboardingStep.INTRO, StepPhase.EXPLAIN)).toBe(true)
    expect(showsSkip(OnboardingStep.SEARCH, StepPhase.EXPLAIN)).toBe(true)
    expect(showsSkip(OnboardingStep.CUSTOMIZE, StepPhase.EXPLAIN)).toBe(true)
    expect(showsSkip(OnboardingStep.COMPLETE, StepPhase.EXPLAIN)).toBe(false)
  })
})
