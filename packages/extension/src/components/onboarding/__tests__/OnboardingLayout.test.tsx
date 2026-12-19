import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { OnboardingLayout } from "../OnboardingLayout"
import { OnboardingStep, StepPhase } from "@/types/onboarding"

const renderLayout = (steps: OnboardingStep[]) =>
  render(
    <OnboardingLayout
      step={OnboardingStep.SEARCH}
      phase={StepPhase.EXPLAIN}
      steps={steps}
      onSkip={vi.fn()}
    >
      <div />
    </OnboardingLayout>,
  )

describe("OnboardingLayout", () => {
  it("renders the slate vignette", () => {
    renderLayout([OnboardingStep.SEARCH, OnboardingStep.AI_PROMPT])

    expect(screen.getByTestId("onboarding-layout-vignette")).toBeTruthy()
  })

  it("counts the given steps in the progress indicator", () => {
    renderLayout([OnboardingStep.SEARCH, OnboardingStep.AI_PROMPT])

    expect(screen.getByText("1 / 2")).toBeTruthy()
  })
})
