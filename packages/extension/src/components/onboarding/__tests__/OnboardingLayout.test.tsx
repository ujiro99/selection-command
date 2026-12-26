import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { OnboardingLayout } from "../OnboardingLayout"
import { OnboardingStep, StepPhase } from "@/types/onboarding"

describe("OnboardingLayout", () => {
  it("renders the slate vignette behind the steps", () => {
    render(
      <OnboardingLayout
        step={OnboardingStep.SEARCH}
        phase={StepPhase.EXPLAIN}
        onSkip={vi.fn()}
      >
        <div />
      </OnboardingLayout>,
    )

    expect(screen.getByTestId("onboarding-layout-vignette")).toBeTruthy()
  })
})
