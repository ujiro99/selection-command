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
vi.mock("@/services/hoverCard/openWindow", async (importOriginal) => ({
  // The placement and its margin are real.
  ...(await importOriginal<object>()),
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

import { useHoverCard, __test } from "../useHoverCard"

const { HOVER_CARD_SHOW_DELAY_MS } = __test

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

  let anchor: HTMLButtonElement

  const render = (cmd: object = command) => {
    anchor = document.createElement("button")
    document.body.replaceChildren(anchor)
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
  const ownerOf = () => showHoverWindow.mock.calls.at(-1)?.[3] as string

  /** The leave of the item, with the pointer at the screen point. */
  const leaveAt = (screenX: number, screenY: number) =>
    ({ screenX, screenY }) as React.MouseEvent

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
    act(() => result.current.triggerProps.onMouseLeave(leaveAt(0, 0)))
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
    expect(hideHoverWindow).toHaveBeenCalledWith(ownerId, expect.any(String))
    expect(holdOpen).toHaveBeenLastCalledWith("cmd-1", false)
  })

  it("HC-HWH-05: shows the window at once on click, without the delay", () => {
    const { result } = render()
    act(() => result.current.onClick())
    expect(showHoverWindow).toHaveBeenCalledTimes(1)
  })

  it("HC-HWH-15: 異常系: mouseenter が続けて来ても、ウィンドウを開くのは1回だけ", () => {
    const { result } = render()
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => {
      vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
    })
    expect(showHoverWindow).toHaveBeenCalledTimes(1)
  })

  it("HC-HWH-06: does not show the window when the pointer leaves first", () => {
    const { result } = render()
    act(() => result.current.triggerProps.onMouseEnter())
    act(() => result.current.triggerProps.onMouseLeave(leaveAt(0, 0)))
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
    expect(hideHoverWindow).toHaveBeenCalledWith(ownerOf(), expect.any(String))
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
    act(() => result.current.triggerProps.onMouseLeave(leaveAt(0, 0)))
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
    act(() => result.current.triggerProps.onMouseLeave(leaveAt(0, 0)))
    expect(reportHoverWindowPointer).toHaveBeenCalledWith("anchor", false)
  })

  describe("the pointer back on the page", () => {
    const bounds = { top: 100, left: 100, width: 400, height: 300 }
    const told = () =>
      reportHoverWindowPointer.mock.calls.filter(([t]) => t === "window")
    const move = (target: EventTarget, screenX: number, screenY: number) =>
      act(() => {
        target.dispatchEvent(
          new MouseEvent("mousemove", { bubbles: true, screenX, screenY }),
        )
      })
    const leavePage = () =>
      act(() => {
        document.body.dispatchEvent(
          new MouseEvent("mouseout", { bubbles: true, relatedTarget: null }),
        )
      })

    const shownWithBounds = () => {
      const { result } = render()
      hover(result)
      act(() => publish({ ownerId: ownerOf(), commandId: "cmd-1", bounds }))
      return result
    }

    it("HC-HWH-11: tells the pointer left the window, once per visit to it", () => {
      shownWithBounds()
      move(document.body, 900, 900)
      move(document.body, 910, 900)
      expect(told()).toEqual([["window", false]])

      // The pointer went to the window, and came back.
      leavePage()
      move(document.body, 900, 900)
      expect(told()).toHaveLength(2)
    })

    it("HC-HWH-13: takes the pointer as on the window shown under it", () => {
      // e.g. the window over the item, which takes the pointer from the page.
      const result = shownWithBounds()
      act(() => result.current.triggerProps.onMouseLeave(leaveAt(300, 200)))
      expect(reportHoverWindowPointer.mock.calls.slice(-2)).toEqual([
        ["anchor", false],
        ["window", true],
      ])
    })

    it("HC-HWH-14: does not take the pointer as on the window off it", () => {
      const result = shownWithBounds()
      act(() => result.current.triggerProps.onMouseLeave(leaveAt(900, 900)))
      expect(told()).toEqual([])
    })

    it("HC-HWH-12: ignores moves on the item and near the window", () => {
      // e.g. the resize handles that reach outside the window.
      shownWithBounds()
      move(anchor, 900, 900)
      move(document.body, 100 + 400 + 10, 200)
      move(document.body, 300, 100 - 10)
      expect(told()).toEqual([])
    })
  })
})
