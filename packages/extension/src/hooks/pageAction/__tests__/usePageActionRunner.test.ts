import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook } from "@testing-library/react"
import { PAGE_ACTION_CONTROL, PAGE_ACTION_OPEN_MODE } from "@/const"

const { addListener, debounceDOMChange } = vi.hoisted(() => ({
  addListener: vi.fn(),
  debounceDOMChange: vi.fn(),
}))

vi.mock("@/services/ipc", () => ({
  Ipc: { addListener },
  TabCommand: { execPageAction: "execPageAction" },
}))

vi.mock("@/services/dom", () => ({ debounceDOMChange }))

vi.mock("@/services/pageAction", () => ({
  PageActionDispatcher: {},
  BackgroundTabPageActionDispatcher: {},
}))

vi.mock("@/hooks/pageAction/usePageActionContext", () => ({
  usePageActionContext: () => ({ setContextData: vi.fn(), status: null }),
}))

import { usePageActionRunner } from "../usePageActionRunner"

// Runs one step through the listener registered by the hook and returns its
// response.
const runStep = (step: Record<string, unknown>): Promise<unknown> => {
  const listener = addListener.mock.calls[0][1]
  return new Promise((resolve) => {
    listener(
      { step, openMode: PAGE_ACTION_OPEN_MODE.POPUP },
      undefined,
      resolve,
    )
  })
}

const startStep = (skipRenderWait: boolean) => ({
  id: "s1",
  delayMs: 0,
  skipRenderWait,
  param: { type: PAGE_ACTION_CONTROL.start, label: "Start" },
})

describe("usePageActionRunner", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    addListener.mockReturnValue(() => {})
    debounceDOMChange.mockResolvedValue(true)
    renderHook(() => usePageActionRunner())
  })

  it("PAR-01: waits for the DOM to settle before a step by default", async () => {
    const res = await runStep(startStep(false))
    expect(debounceDOMChange).toHaveBeenCalledWith(PAGE_ACTION_CONTROL.start)
    expect(res).toEqual({ result: true, message: undefined })
  })

  it("PAR-02: skips the DOM-settle wait when the step sets skipRenderWait", async () => {
    const res = await runStep(startStep(true))
    expect(debounceDOMChange).not.toHaveBeenCalled()
    expect(res).toEqual({ result: true, message: undefined })
  })
})
