import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { HoverWindowState } from "../hoverWindow"
import type { HoverCardWindowState } from "../window"

let hover: HoverWindowState | null = null
let kept: HoverCardWindowState | null = null

vi.mock("../hoverWindow", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverWindowStore: {
    get: vi.fn(async () => hover),
    set: vi.fn(async (s: HoverWindowState | null) => {
      hover = s
      return true
    }),
  },
}))

vi.mock("../window", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverCardWindowStore: {
    get: vi.fn(async () => kept),
    set: vi.fn(async (s: HoverCardWindowState | null) => {
      kept = s
      return true
    }),
  },
}))

vi.mock("@/services/screen", () => ({
  getScreenSize: vi.fn(async () => ({
    width: 1920,
    height: 1080,
    left: 0,
    top: 0,
  })),
}))

import {
  showHoverWindow,
  hideHoverWindow,
  onHoverWindowPointer,
  promoteHoverWindow,
  moveHoverWindow,
} from "../hoverWindowService"
import { HOVER_WINDOW_HIDE_DELAY_MS } from "../hoverWindow"

const props = {
  commandId: "cmd-1",
  option: { provider: "translate" as const },
  title: "Translate",
  text: "Bonjour",
  pageLang: "fr",
  pinned: false,
  requestedAt: 1,
  top: 100,
  left: 200,
  width: 400,
  height: 300,
}

describe("hoverWindowService", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    hover = null
    kept = null
    chrome.windows.get = vi.fn(async (id: number) => ({
      id,
      width: 400,
      height: 300,
    })) as unknown as typeof chrome.windows.get
    chrome.windows.create = vi.fn(async () => ({
      id: 42,
    })) as unknown as typeof chrome.windows.create
    chrome.windows.update = vi.fn(
      async () => ({}),
    ) as unknown as typeof chrome.windows.update
    chrome.windows.remove = vi.fn(
      async () => {},
    ) as unknown as typeof chrome.windows.remove
    chrome.runtime.getURL = vi.fn((p: string) => `chrome-extension://id/${p}`)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("HC-HW-01: opens a window in hover mode in front", async () => {
    await showHoverWindow(props)
    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "chrome-extension://id/src/hover_card_window.html?mode=hover",
        type: "popup",
        top: 100,
        left: 200,
      }),
    )
    // An inactive window goes behind the browser window on macOS.
    expect(
      vi.mocked(chrome.windows.create).mock.calls[0][0]?.focused,
    ).not.toBe(false)
    expect(hover).toMatchObject({ windowId: 42, text: "Bonjour" })
  })

  it("HC-HW-02: reuses the open window and brings it to the front", async () => {
    hover = { ...props, windowId: 7 }
    await showHoverWindow({ ...props, commandId: "cmd-2", top: 50 })
    expect(chrome.windows.create).not.toHaveBeenCalled()
    expect(chrome.windows.update).toHaveBeenCalledWith(7, {
      top: 50,
      left: 200,
      focused: true,
    })
    expect(hover).toMatchObject({ windowId: 7, commandId: "cmd-2" })
  })

  it("HC-HW-03: hides after the grace period unless the pointer enters", async () => {
    hover = { ...props, windowId: 7 }
    await hideHoverWindow()
    await onHoverWindowPointer(true)
    await vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS + 10)
    expect(chrome.windows.remove).not.toHaveBeenCalled()

    await onHoverWindowPointer(false)
    await vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS + 10)
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
    expect(hover).toBeNull()
  })

  it("HC-HW-06: does not hide when the pointer entered while the hide was on its way", async () => {
    // "Left the menu item" (from the page) is still reading the state when
    // "entered the window" (from the window page) arrives.
    hover = { ...props, windowId: 7 }
    const hiding = hideHoverWindow()
    await onHoverWindowPointer(true)
    await hiding
    await vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS + 10)
    expect(chrome.windows.remove).not.toHaveBeenCalled()
  })

  it("HC-HW-07: does not hide while the pointer is on the window", async () => {
    hover = { ...props, windowId: 7 }
    await onHoverWindowPointer(true)
    await hideHoverWindow()
    await vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS + 10)
    expect(chrome.windows.remove).not.toHaveBeenCalled()
    // A forced hide, e.g. when the menu closes, still closes it.
    await hideHoverWindow(true)
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
  })

  it("HC-HW-08: moves only to the latest position while moves pile up", async () => {
    hover = { ...props, windowId: 7 }
    await Promise.all([
      moveHoverWindow({ top: 10, left: 200 }),
      moveHoverWindow({ top: 20, left: 200 }),
      moveHoverWindow({ top: 30, left: 200 }),
    ])
    expect(chrome.windows.update).toHaveBeenCalledTimes(1)
    expect(chrome.windows.update).toHaveBeenCalledWith(7, {
      top: 30,
      left: 200,
    })
  })

  it("HC-HW-04: keeps a pinned window unless forced", async () => {
    hover = { ...props, pinned: true, windowId: 7 }
    await hideHoverWindow()
    await vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS + 10)
    expect(chrome.windows.remove).not.toHaveBeenCalled()

    await hideHoverWindow(true)
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
  })

  it("HC-HW-05: turns the window into the kept one and closes the old one", async () => {
    hover = { ...props, windowId: 7 }
    kept = { ...props, windowId: 3 }
    await promoteHoverWindow(7)
    expect(kept).toEqual({
      windowId: 7,
      commandId: "cmd-1",
      option: { provider: "translate" },
      title: "Translate",
      text: "Bonjour",
      pageLang: "fr",
    })
    expect(hover).toBeNull()
    expect(chrome.windows.remove).toHaveBeenCalledWith(3)
  })
})
