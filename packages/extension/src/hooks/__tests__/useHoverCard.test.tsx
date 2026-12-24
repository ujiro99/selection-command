import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { useRef } from "react"
import {
  renderHook,
  act,
  fireEvent,
  render as renderComponent,
} from "@testing-library/react"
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

const isMac = vi.fn(() => false)
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isMac: () => isMac(),
}))

const isIncognito = vi.fn(() => false)
vi.mock("@/lib/commandEnabled", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isIncognito: () => isIncognito(),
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

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <popupContext.Provider value={{ holdOpen } as unknown as ContextType}>
      {children}
    </popupContext.Provider>
  )

  const render = (cmd: object = command) => {
    anchor = document.createElement("button")
    document.body.replaceChildren(anchor)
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

  /** The leave of the item to the page, with the pointer at the screen point. */
  const leaveAt = (screenX: number, screenY: number) =>
    ({
      screenX,
      screenY,
      nativeEvent: new MouseEvent("mouseout", { relatedTarget: document.body }),
    }) as unknown as React.MouseEvent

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
    const move = (
      target: EventTarget,
      screenX: number,
      screenY: number,
      client = { clientX: 0, clientY: 0 },
    ) =>
      act(() => {
        target.dispatchEvent(
          new MouseEvent("mousemove", {
            bubbles: true,
            screenX,
            screenY,
            ...client,
          }),
        )
      })
    // Where the item is on the page; the page tells moves on it by its box.
    const onItem = { clientX: 15, clientY: 15 }
    const placeItem = () =>
      vi
        .spyOn(anchor, "getBoundingClientRect")
        .mockReturnValue(new DOMRect(10, 10, 20, 20))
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
      placeItem()
      // The item is in a closed shadow root: the event comes from its host.
      move(document.body, 900, 900, onItem)
      move(document.body, 100 + 400 + 10, 200)
      move(document.body, 300, 100 - 10)
      expect(told()).toEqual([])
    })
  })

  describe("a leave off the page while the window has the focus", () => {
    // On macOS, Chrome sends it on the first move once the window has the
    // focus, though the pointer is still on the item.
    // Dispatch through React so onMouseLeave receives a real synthetic event.
    const MenuItem = () => {
      const anchorRef = useRef<HTMLButtonElement>(null)
      const { triggerProps } = useHoverCard({
        command: command as never,
        selectionText: "Bonjour",
        anchorRef,
      })
      return (
        <button ref={anchorRef} {...triggerProps}>
          Translate
        </button>
      )
    }
    const move = (client: { clientX: number; clientY: number }) =>
      act(() => {
        document.body.dispatchEvent(
          new MouseEvent("mousemove", {
            bubbles: true,
            screenX: 900,
            screenY: 900,
            ...client,
          }),
        )
      })

    let hasFocus: ReturnType<typeof vi.spyOn>
    beforeEach(() => {
      hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false)
      isMac.mockReturnValue(true)
    })
    afterEach(() => {
      hasFocus.mockRestore()
      isMac.mockReturnValue(false)
    })

    const shownAndLeft = (relatedTarget: EventTarget | null = null) => {
      const { getByRole } = renderComponent(<MenuItem />, { wrapper })
      const item = getByRole("button", { name: "Translate" })
      vi.spyOn(item, "getBoundingClientRect").mockReturnValue(
        new DOMRect(10, 10, 20, 20),
      )
      fireEvent.mouseOver(item)
      act(() => {
        vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
      })
      expect(showHoverWindow).toHaveBeenCalledOnce()
      act(() => publish({ ownerId: ownerOf(), commandId: "cmd-1" }))
      reportHoverWindowPointer.mockClear()
      fireEvent.mouseOut(item, { relatedTarget })
    }

    it("HC-HWH-16-a: reports a move to another page element even without focus", () => {
      shownAndLeft(document.body)
      expect(reportHoverWindowPointer).toHaveBeenCalledWith("anchor", false)
    })

    it("HC-HWH-16: does not tell the leave", () => {
      shownAndLeft()
      expect(reportHoverWindowPointer).not.toHaveBeenCalled()
    })

    it("HC-HWH-17: tells the leave on the next move off the item", () => {
      shownAndLeft()
      move({ clientX: 100, clientY: 100 })
      expect(reportHoverWindowPointer.mock.calls).toEqual([
        ["anchor", false],
        ["window", false],
      ])
    })

    it("HC-HWH-18: tells nothing on the next move on the item", () => {
      shownAndLeft()
      move({ clientX: 15, clientY: 15 })
      // The item tells its own enter and leave from then on: moves off it
      // are told as the pointer off the window only.
      move({ clientX: 100, clientY: 100 })
      expect(reportHoverWindowPointer.mock.calls).toEqual([["window", false]])
    })

    it("HC-HWH-19: tells the leave while the page has the focus", () => {
      hasFocus.mockReturnValue(true)
      shownAndLeft()
      expect(reportHoverWindowPointer).toHaveBeenCalledWith("anchor", false)
    })

    it("HC-HWH-20: tells the leave off macOS", () => {
      // The page gets the mouse events without the focus: the leave is
      // real, e.g. to the browser's toolbar.
      isMac.mockReturnValue(false)
      shownAndLeft()
      expect(reportHoverWindowPointer).toHaveBeenCalledWith("anchor", false)
    })
  })

  describe("Get Text Styles commands (#629)", () => {
    const textStyleCommand = {
      id: "cmd-styles",
      title: "Get Styles",
      openMode: OPEN_MODE.GET_TEXT_STYLES,
    }

    afterEach(() => isIncognito.mockReturnValue(false))

    it("HC-HWH-21: 正常系: ホバーするとテキストスタイルのプロバイダーでウィンドウを表示する", () => {
      const { result } = render(textStyleCommand)
      expect(result.current.enabled).toBe(true)
      act(() => result.current.triggerProps.onMouseEnter())
      act(() => {
        vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
      })
      const shown = showHoverWindow.mock.calls.at(-1)?.[0] as {
        id: string
        hoverCardOption: { provider: string }
      }
      expect(shown.id).toBe("cmd-styles")
      expect(shown.hoverCardOption).toEqual({ provider: "textStyle" })
    })

    it("HC-HWH-22: 正常系: シークレットではホバーせず、クリックで従来の結果を出すよう無効になる", () => {
      isIncognito.mockReturnValue(true)
      const { result } = render(textStyleCommand)
      expect(result.current.enabled).toBe(false)
      act(() => result.current.triggerProps.onMouseEnter())
      act(() => {
        vi.advanceTimersByTime(HOVER_CARD_SHOW_DELAY_MS)
      })
      expect(showHoverWindow).not.toHaveBeenCalled()
    })

    it("HC-HWH-23: 正常系: 同じコマンドなら再描画してもウィンドウを閉じない", () => {
      const { result, rerender } = render(textStyleCommand)
      act(() => result.current.onClick())
      act(() => publish({ ownerId: ownerOf(), commandId: "cmd-styles" }))
      rerender({ text: "Bonjour" })
      expect(hideHoverWindow).not.toHaveBeenCalled()
      expect(result.current.windowOpen).toBe(true)
    })
  })
})
