import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, act } from "@testing-library/react"
import { OnboardingWelcome, WELCOME_DURATION_MS } from "../OnboardingWelcome"
import { getVariantUi } from "../onboardingVariantUi"

const WELCOME_MS = WELCOME_DURATION_MS
// Keep in sync with OnboardingWelcome's exit animation duration.
const EXIT_MS = 320

describe("OnboardingWelcome", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const advance = async (ms: number) => {
    await act(async () => {
      vi.advanceTimersByTime(ms)
    })
  }

  it("OW-01: advances on its own after the welcome duration plus its exit animation", async () => {
    const onDone = vi.fn()
    render(<OnboardingWelcome onDone={onDone} />)

    await advance(WELCOME_MS - 1)
    expect(onDone).not.toHaveBeenCalled()

    await advance(1 + EXIT_MS)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith("auto")
  })

  it("OW-02: uses the per-variant duration when one is given", async () => {
    const onDone = vi.fn()
    // A duration distinct from the default, so the test fails if `ui` is
    // ignored (every live variant currently shares variant C's timing).
    const ui = { ...getVariantUi("H").welcome, durationMs: WELCOME_MS + 1000 }
    render(<OnboardingWelcome onDone={onDone} ui={ui} />)

    await advance(ui.durationMs - 1)
    expect(onDone).not.toHaveBeenCalled()

    await advance(1 + EXIT_MS)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it("OW-03: advances immediately when clicked, without waiting out the timer", async () => {
    const onDone = vi.fn()
    render(<OnboardingWelcome onDone={onDone} />)

    await act(async () => {
      screen.getByTestId("onboarding-welcome").click()
    })
    await advance(EXIT_MS)

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith("click")

    // The pending auto-advance timer must not fire a second time.
    await advance(WELCOME_MS + EXIT_MS)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it("OW-04: keeps the pending auto-advance running across parent re-renders", async () => {
    // Callers pass an inline callback, so the overlay must not restart its
    // timer every time the parent re-renders - it would never advance.
    const onDone = vi.fn()
    const { rerender } = render(<OnboardingWelcome onDone={() => onDone()} />)

    await advance(WELCOME_MS - 100)
    rerender(<OnboardingWelcome onDone={() => onDone()} />)
    await advance(100 + EXIT_MS)

    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it("OW-06: shows the thank-you copy by default and the value copy for variant H", () => {
    const { unmount } = render(<OnboardingWelcome onDone={vi.fn()} />)
    expect(screen.getByText("onboarding_welcomeMessage")).toBeTruthy()
    expect(screen.getByText("onboarding_welcomeIntroduction")).toBeTruthy()
    unmount()

    render(
      <OnboardingWelcome onDone={vi.fn()} ui={getVariantUi("H").welcome} />,
    )
    expect(screen.getByText("onboarding_welcomeValueMessage")).toBeTruthy()
    expect(screen.getByText("onboarding_welcomeValueIntroduction")).toBeTruthy()
    expect(screen.queryByText("onboarding_welcomeMessage")).toBeNull()
  })

  it("OW-05: does not call back after unmounting", async () => {
    const onDone = vi.fn()
    const { unmount } = render(<OnboardingWelcome onDone={onDone} />)

    unmount()
    await advance(WELCOME_MS + EXIT_MS)

    expect(onDone).not.toHaveBeenCalled()
  })
})
