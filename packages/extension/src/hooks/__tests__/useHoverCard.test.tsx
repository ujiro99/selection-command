import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { renderHook, act } from "@testing-library/react"
import { OPEN_MODE } from "@/const"
import { popupContext, type ContextType } from "@/hooks/usePopupContext"
import type { HoverWindowState } from "@/services/hoverCard/hoverWindow"

const listeners = new Set<(s: HoverWindowState | null) => void>()
// What the service worker writes, as the store tells every subscriber.
const publish = (s: Partial<HoverWindowState> | null) =>
  listeners.forEach((cb) => cb(s as HoverWindowState | null))

vi.mock("@/services/hoverCard/hoverWindow", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverWindowStore: {
    subscribe: (cb: (s: HoverWindowState | null) => void) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
  },
}))

const showHoverWindow = vi.fn(async (..._: unknown[]) => true)
const hideHoverWindow = vi.fn(async (..._: unknown[]) => true)
const reportHoverWindowPointer = vi.fn(async (..._: unknown[]) => true)
vi.mock("@/services/hoverCard/openWindow", () => ({
  showHoverWindow: (...args: unknown[]) => showHoverWindow(...args),
  hideHoverWindow: (...args: unknown[]) => hideHoverWindow(...args),
  reportHoverWindowPointer: (...args: unknown[]) =>
    reportHoverWindowPointer(...args),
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

describe("useHoverCard", () => {
  const holdOpen = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    listeners.clear()
    holdOpen.mockReset()
    showHoverWindow.mockClear()
    hideHoverWindow.mockClear()
    reportHoverWindowPointer.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const render = (cmd: object = command) => {
    const anchor = document.createElement("button")
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <popupContext.Provider value={{ holdOpen } as unknown as ContextType}>
        {children}
      </popupContext.Provider>
    )
    return renderHook(
      ({ text }) =>
        useHoverCard({
          command: cmd as never,
          selectionText: text,
          anchorRef: { current: anchor },
        }),
      { wrapper, initialProps: { text: "Bonjour" } },
    )
  }

  // The owner id the item sent with the show.
  const ownerOf = () =>
    (showHoverWindow.mock.calls.at(-1)?.[3] as { ownerId: string }).ownerId

  /** Hovers the item, and the service worker shows its window. */
  const hover = (result: ReturnType<typeof render>["result"]) => {
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => {
      vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
    })
    act(() => publish({ ownerId: ownerOf(), commandId: "cmd-1" }))
  }

  it("HC-HWH-01: keeps the menu open while the window is shown", () => {
    const { result } = render()
    hover(result)
    expect(result.current.windowOpen).toBe(true)
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", true)

    // The pointer leaves the item for the window: the menu stays, and the
    // service worker is told.
    act(() => result.current.triggerProps.onMouseLeave())
    expect(holdOpen).not.toHaveBeenCalledWith("cmd-1", false)
    expect(reportHoverWindowPointer).toHaveBeenCalledWith("anchor", false)
  })

  it("HC-HWH-02: releases the menu once the window is hidden", () => {
    const { result } = render()
    hover(result)
    act(() => publish(null))
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
    expect(result.current.windowOpen).toBe(false)
  })

  it("HC-HWH-03: releases the menu when another item takes the window", () => {
    const { result } = render()
    hover(result)
    act(() => publish({ ownerId: "other", commandId: "cmd-1" }))
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
  })

  it("HC-HWH-04: closes its window on unmount", () => {
    const { result, unmount } = render()
    hover(result)
    const ownerId = ownerOf()
    unmount()
    expect(hideHoverWindow).toHaveBeenCalledWith(ownerId)
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
  })

  it("HC-HWH-05: shows the window at once and pins it on click", () => {
    const { result } = render()
    act(() => result.current.onClick())
    expect(showHoverWindow).toHaveBeenCalledTimes(1)
    expect(showHoverWindow.mock.calls[0][3]).toMatchObject({ pinned: true })
  })

  it("HC-HWH-06: does not show the window when the pointer leaves first", () => {
    const { result } = render()
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => result.current.triggerProps.onMouseLeave())
    act(() => {
      vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
    })
    expect(showHoverWindow).not.toHaveBeenCalled()
    expect(reportHoverWindowPointer).not.toHaveBeenCalled()
  })

  it("HC-HWH-07: closes the window when the selection changes", () => {
    const { result, rerender } = render()
    hover(result)
    rerender({ text: "Merci" })
    expect(hideHoverWindow).toHaveBeenCalledWith(ownerOf())
  })

  it("HC-HWH-08: is inert for other commands", () => {
    const { result } = render({ ...command, openMode: "popup" })
    expect(result.current.enabled).toBe(false)
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => {
      vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
    })
    act(() => result.current.onClick())
    expect(showHoverWindow).not.toHaveBeenCalled()
  })

  it("HC-HWH-09: only cancels the hide when the pointer comes back", () => {
    // The window keeps its place, and the page keeps the focus.
    const { result } = render()
    hover(result)
    act(() => result.current.triggerProps.onMouseLeave())
    act(() => result.current.triggerProps.onMouseEnter())
    expect(showHoverWindow).toHaveBeenCalledTimes(1)
    expect(reportHoverWindowPointer).toHaveBeenLastCalledWith("anchor", true)
  })

  it("HC-HWH-10: tells the leave of a window not shown yet", () => {
    // The show is on its way: the state does not tell it yet.
    const { result } = render()
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => {
      vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
    })
    act(() => result.current.triggerProps.onMouseLeave())
    expect(reportHoverWindowPointer).toHaveBeenCalledWith("anchor", false)
  })
})
