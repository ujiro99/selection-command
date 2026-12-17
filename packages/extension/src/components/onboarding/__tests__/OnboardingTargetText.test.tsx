import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"

let selectionText = ""
vi.mock("@/hooks/useSelectContext", () => ({
  useSelectContext: () => ({ selectionText }),
}))
vi.mock("@/hooks/usePrefersReducedMotion", () => ({
  usePrefersReducedMotion: () => false,
}))
// The callout is positioned with a portal/popover; render its content inline
// so the hint text can be asserted directly.
vi.mock("../OnboardingCallout", () => ({
  OnboardingCallout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="callout">{children}</div>
  ),
}))

const { OnboardingTargetText } = await import("../OnboardingTargetText")

const TEXT =
  "An extension that lets you search selected text in a single click."

describe("OnboardingTargetText", () => {
  beforeEach(() => {
    selectionText = ""
  })

  it("OTT-01: asks for a drag", () => {
    render(<OnboardingTargetText text={TEXT} selected={false} />)

    expect(screen.getByTestId("callout").textContent).toBe(
      "onboarding_selectHint",
    )
  })

  it("OTT-02: uses the muted card", () => {
    render(<OnboardingTargetText text={TEXT} selected={false} />)

    const card = screen.getByTestId("onboarding-target-card")
    expect(card.className).toContain("bg-muted/80")
  })

  it("OTT-03: reports presses on the card", () => {
    const onInteract = vi.fn()
    render(
      <OnboardingTargetText
        text={TEXT}
        selected={false}
        onInteract={onInteract}
      />,
    )

    fireEvent.pointerDown(screen.getByTestId("onboarding-target-card"))

    expect(onInteract).toHaveBeenCalledTimes(1)
  })
})
