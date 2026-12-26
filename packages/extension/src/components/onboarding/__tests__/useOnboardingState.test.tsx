import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { act, renderHook } from "@testing-library/react"
import { OnboardingStep, StepPhase } from "@/types/onboarding"

const sendOnboardingEvent = vi.fn()
const unloadSend = vi.fn()
const prepareUnloadSender = vi.fn(async (_signal: AbortSignal) => unloadSend)
vi.mock("../onboardingAnalytics", () => ({
  sendOnboardingEvent: (...args: unknown[]) => sendOnboardingEvent(...args),
  prepareOnboardingUnloadSender: (signal: AbortSignal) =>
    prepareUnloadSender(signal),
}))
vi.mock("@/services/settings/settings", () => ({
  Settings: { updateUserStats: vi.fn(async () => {}) },
}))
vi.mock("../onboardingWindow", () => ({
  closeOnboardingTab: vi.fn(async () => {}),
}))

const { useOnboardingState } = await import("../useOnboardingState")

describe("useOnboardingState", () => {
  beforeEach(() => {
    sendOnboardingEvent.mockClear()
    unloadSend.mockClear()
    prepareUnloadSender.mockClear()
  })

  afterEach(() => {
    // Drop the instance-level override set by setVisibility(), so the
    // document's own visibilityState applies again even if a test failed
    // before restoring it.
    delete (document as { visibilityState?: unknown }).visibilityState
    vi.useRealTimers()
  })

  it("UOS-01: opens on the welcome overlay for variant C", () => {
    const { result } = renderHook(() => useOnboardingState("C"))

    expect(result.current.step).toBe(OnboardingStep.SEARCH)
    expect(result.current.phase).toBe(StepPhase.WELCOME)
  })

  it("UOS-02: opens on the welcome overlay for variant H too", () => {
    const { result } = renderHook(() => useOnboardingState("H"))

    expect(result.current.step).toBe(OnboardingStep.SEARCH)
    expect(result.current.phase).toBe(StepPhase.WELCOME)
  })

  it("UOS-03: uses the thank-you welcome copy for variant C", () => {
    const { result } = renderHook(() => useOnboardingState("C"))

    expect(result.current.ui.welcome.copy).toBe("thanks")
  })

  it("UOS-04: uses the value welcome copy for variant H", () => {
    const { result } = renderHook(() => useOnboardingState("H"))

    expect(result.current.ui.welcome.copy).toBe("value")
  })

  it("UOS-05: differs from variant C only in the welcome copy for variant H", () => {
    const c = renderHook(() => useOnboardingState("C")).result.current.ui
    const h = renderHook(() => useOnboardingState("H")).result.current.ui

    expect({ ...h, welcome: { ...h.welcome, copy: c.welcome.copy } }).toEqual(
      c,
    )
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
    const { result } = renderHook(() => useOnboardingState("H"))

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
    const { result } = renderHook(() => useOnboardingState("H"))

    result.current.recordFirstSelection(OnboardingStep.SEARCH)
    result.current.recordTargetInteract(OnboardingStep.SEARCH)

    const calls = sendOnboardingEvent.mock.calls.filter(
      ([name]) => name === "onboarding_target_interact",
    )
    expect(calls).toEqual([])
  })

  // Resolves the unload sender, which is prepared asynchronously on mount.
  const flushSender = () => act(async () => {})

  const pageHide = () =>
    act(() => {
      window.dispatchEvent(new Event("pagehide"))
    })

  it("UOS-11: sends onboarding_leave on pagehide with the time on the current step", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] })
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()

    vi.setSystemTime(2_000)
    act(() => result.current.setPhase(StepPhase.EXPLAIN))
    result.current.recordTargetInteract(OnboardingStep.SEARCH)
    vi.setSystemTime(9_500)
    pageHide()

    expect(unloadSend).toHaveBeenCalledTimes(1)
    expect(unloadSend).toHaveBeenCalledWith("onboarding_leave", {
      step: OnboardingStep.SEARCH,
      phase: StepPhase.EXPLAIN,
      elapsed_sec: 9.5,
      step_elapsed_sec: 7.5,
      step_visible_sec: 7.5,
      target_interacted: "true",
      text_selected: "false",
    })
  })

  it("UOS-12: leaves out the step time when leaving during the welcome overlay", async () => {
    renderHook(() => useOnboardingState("C"))
    await flushSender()
    pageHide()

    const params = unloadSend.mock.calls[0][1]
    expect(params.phase).toBe(StepPhase.WELCOME)
    expect(params).not.toHaveProperty("step_elapsed_sec")
    expect(params).not.toHaveProperty("step_visible_sec")
  })

  it("UOS-13: restarts the step time when moving to the next step", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] })
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()

    act(() => result.current.setPhase(StepPhase.EXPLAIN))
    vi.setSystemTime(10_000)
    act(() => result.current.goToStep(OnboardingStep.AI_PROMPT))
    vi.setSystemTime(13_000)
    pageHide()

    expect(unloadSend.mock.calls[0][1]).toMatchObject({
      step: OnboardingStep.AI_PROMPT,
      elapsed_sec: 13,
      step_elapsed_sec: 3,
    })
  })

  const setVisibility = (state: DocumentVisibilityState) =>
    act(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => state,
      })
      document.dispatchEvent(new Event("visibilitychange"))
    })

  it("UOS-19: counts only the time the step was visible", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] })
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()

    act(() => result.current.setPhase(StepPhase.EXPLAIN))
    vi.setSystemTime(4_000)
    setVisibility("hidden")
    vi.setSystemTime(60_000)
    setVisibility("visible")
    vi.setSystemTime(62_500)
    pageHide()

    expect(unloadSend.mock.calls[0][1]).toMatchObject({
      step_elapsed_sec: 62.5,
      step_visible_sec: 6.5,
    })
  })

  it("UOS-20: reports nearly all of the time as visible when the tab is closed right away", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] })
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()

    act(() => result.current.setPhase(StepPhase.EXPLAIN))
    vi.setSystemTime(3_000)
    // Closing a tab fires `hidden` and then `pagehide`.
    setVisibility("hidden")
    pageHide()

    expect(unloadSend.mock.calls[0][1]).toMatchObject({
      step_elapsed_sec: 3,
      step_visible_sec: 3,
    })
  })

  it("UOS-21: starts counting only once the tab is shown when the step begins in the background", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] })
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()

    // The tab goes to the background during the welcome overlay, which then
    // hands off to Step 1 while still hidden.
    setVisibility("hidden")
    vi.setSystemTime(2_000)
    act(() => result.current.setPhase(StepPhase.EXPLAIN))
    vi.setSystemTime(40_000)
    setVisibility("visible")
    vi.setSystemTime(45_000)
    pageHide()

    expect(unloadSend.mock.calls[0][1]).toMatchObject({
      step_elapsed_sec: 43,
      step_visible_sec: 5,
    })
  })

  it("UOS-22: does not count a repeated visibility state twice", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] })
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()

    act(() => result.current.setPhase(StepPhase.EXPLAIN))
    vi.setSystemTime(2_000)
    setVisibility("visible")
    vi.setSystemTime(4_000)
    setVisibility("hidden")
    vi.setSystemTime(6_000)
    setVisibility("hidden")
    vi.setSystemTime(8_000)
    pageHide()

    expect(unloadSend.mock.calls[0][1]).toMatchObject({
      step_elapsed_sec: 8,
      step_visible_sec: 4,
    })
  })

  it("UOS-14: sends onboarding_leave only once", async () => {
    renderHook(() => useOnboardingState("C"))
    await flushSender()
    pageHide()
    pageHide()

    expect(unloadSend).toHaveBeenCalledTimes(1)
  })

  it("UOS-15: does not send onboarding_leave after the onboarding was skipped", async () => {
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()
    await act(() => result.current.skip())
    pageHide()

    expect(unloadSend).not.toHaveBeenCalled()
  })

  it("UOS-16: does not send onboarding_leave after the onboarding was completed", async () => {
    const { result } = renderHook(() => useOnboardingState("C"))
    await flushSender()
    act(() => result.current.complete())
    pageHide()

    expect(unloadSend).not.toHaveBeenCalled()
  })

  it("UOS-17: falls back to the regular sender before the unload sender is ready", () => {
    renderHook(() => useOnboardingState("C"))
    pageHide()

    expect(unloadSend).not.toHaveBeenCalled()
    expect(sendOnboardingEvent).toHaveBeenCalledWith(
      "onboarding_leave",
      expect.objectContaining({ phase: StepPhase.WELCOME }),
    )
  })

  it("UOS-18: disposes the unload sender when onboarding is unmounted", () => {
    const { unmount } = renderHook(() => useOnboardingState("C"))
    const [signal] = prepareUnloadSender.mock.calls[0]
    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })
})
