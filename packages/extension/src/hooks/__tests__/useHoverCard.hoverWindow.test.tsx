import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { renderHook, act } from "@testing-library/react"
import { OPEN_MODE } from "@/const"
import { popupContext, type ContextType } from "@/hooks/usePopupContext"
import type { HoverWindowState } from "@/services/hoverCard/hoverWindow"

let onStore: ((s: HoverWindowState | null) => void) | null = null
vi.mock("@/services/hoverCard/hoverWindow", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HOVER_CARD_WINDOW_ON_HOVER: true,
  HoverWindowStore: {
    subscribe: (cb: (s: HoverWindowState | null) => void) => {
      onStore = cb
      return () => {
        onStore = null
      }
    },
  },
}))

const showHoverWindow = vi.fn(async () => true)
const hideHoverWindow = vi.fn(async () => true)
vi.mock("@/services/hoverCard/openWindow", () => ({
  openHoverCardWindow: vi.fn(),
  showHoverWindow: (...args: unknown[]) => showHoverWindow(...(args as [])),
  hideHoverWindow: (...args: unknown[]) => hideHoverWindow(...(args as [])),
  moveHoverWindow: vi.fn(async () => true),
}))

vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {},
  sendEvent: vi.fn(),
}))

import { useHoverCard, HOVER_CARD_SHOW_DELAY_MS } from "../useHoverCard"

const command = {
  id: "cmd-1",
  title: "Translate",
  openMode: OPEN_MODE.HOVER_CARD,
  hoverCardOption: { provider: "translate" },
}

describe("useHoverCard (window on hover)", () => {
  const holdOpen = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    holdOpen.mockReset()
    showHoverWindow.mockClear()
    hideHoverWindow.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const render = () => {
    const anchor = document.createElement("button")
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <popupContext.Provider value={{ holdOpen } as unknown as ContextType}>
        {children}
      </popupContext.Provider>
    )
    return renderHook(
      () =>
        useHoverCard({
          command: command as never,
          selectionText: "Bonjour",
          anchorRef: { current: anchor },
        }),
      { wrapper },
    )
  }

  const hover = (result: ReturnType<typeof render>["result"]) => {
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => {
      vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
    })
  }

  it("HC-HWH-01: keeps the menu open while the window is shown", () => {
    const { result } = render()
    hover(result)
    expect(showHoverWindow).toHaveBeenCalled()
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", true)

    // The pointer leaves the item for the window: the menu stays.
    act(() => result.current.triggerProps.onMouseLeave())
    expect(holdOpen).not.toHaveBeenCalledWith("cmd-1", false)
  })

  it("HC-HWH-02: releases the menu once the window is hidden", () => {
    const { result } = render()
    hover(result)
    act(() => onStore?.(null))
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
    expect(result.current.windowOpen).toBe(false)
  })

  it("HC-HWH-03: releases the menu when another item takes the window", () => {
    const { result } = render()
    hover(result)
    act(() => onStore?.({ commandId: "cmd-2" } as HoverWindowState))
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
  })

  it("HC-HWH-04: closes the window and releases the menu on unmount", () => {
    const { result, unmount } = render()
    hover(result)
    unmount()
    expect(hideHoverWindow).toHaveBeenCalledWith(true)
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
  })
})
