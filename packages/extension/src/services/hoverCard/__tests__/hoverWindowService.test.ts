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

// The service keeps the pointer in the module, so each test loads it anew.
let svc: typeof import("../hoverWindowService")
import {
  HOVER_WINDOW_FOCUS_CLOSE_DELAY_MS,
  HOVER_WINDOW_HIDE_DELAY_MS,
} from "../hoverWindow"

const props = {
  commandId: "cmd-1",
  option: { provider: "translate" as const },
  title: "Translate",
  selection: { text: "Bonjour", pageLang: "fr" },
  ownerId: "item-1",
  top: 100,
  left: 200,
  width: 400,
  height: 300,
}

describe("hoverWindowService", () => {
  beforeEach(async () => {
    vi.resetModules()
    svc = await import("../hoverWindowService")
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

  const shown = { ...props, windowId: 7 }
  const pastDelay = () =>
    vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS + 10)

  it("HC-HW-01: opens the window in front", async () => {
    await svc.showHoverWindow(props)
    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "chrome-extension://id/src/hover_card_window.html",
        type: "popup",
        top: 100,
        left: 200,
      }),
    )
    // An inactive window goes behind the browser window on macOS.
    expect(vi.mocked(chrome.windows.create).mock.calls[0][0]?.focused).not.toBe(
      false,
    )
    expect(hover).toMatchObject({
      windowId: 42,
      selection: { text: "Bonjour" },
    })
  })

  it("HC-HW-02: reuses the open window and brings it to the front", async () => {
    hover = shown
    await svc.showHoverWindow({ ...props, commandId: "cmd-2", top: 50 })
    expect(chrome.windows.create).not.toHaveBeenCalled()
    // Resized to the new command's size as well.
    expect(chrome.windows.update).toHaveBeenCalledWith(7, {
      top: 50,
      left: 200,
      width: 400,
      height: 300,
      focused: true,
    })
    expect(hover).toMatchObject({ windowId: 7, commandId: "cmd-2" })
  })

  it("HC-HW-03: hides after the grace period once the pointer left both", async () => {
    hover = shown
    svc.onHoverWindowPointer("anchor", false)
    await pastDelay()
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
    expect(hover).toBeNull()
  })

  it.each([
    ["the item leave first", ["anchor", false], ["window", true]],
    ["the window enter first", ["window", true], ["anchor", false]],
  ] as const)(
    "HC-HW-06: stays while the pointer moves to the window (%s)",
    async (_, first, second) => {
      // The item and the window report through separate messages.
      hover = shown
      svc.onHoverWindowPointer(first[0], first[1])
      svc.onHoverWindowPointer(second[0], second[1])
      await pastDelay()
      expect(chrome.windows.remove).not.toHaveBeenCalled()

      // Leaving the window too hides it.
      svc.onHoverWindowPointer("window", false)
      await pastDelay()
      expect(chrome.windows.remove).toHaveBeenCalledWith(7)
    },
  )

  it("HC-HW-07: stays when the pointer comes back to the item", async () => {
    hover = shown
    svc.onHoverWindowPointer("anchor", false)
    await svc.showHoverWindow(props)
    await pastDelay()
    expect(chrome.windows.remove).not.toHaveBeenCalled()
  })

  it("HC-HW-09: closes at once for the item that shows it only", async () => {
    hover = shown
    await svc.hideHoverWindow("item-2", "test")
    expect(chrome.windows.remove).not.toHaveBeenCalled()
    await svc.hideHoverWindow("item-1", "test")
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
    expect(hover).toBeNull()
  })

  it("HC-HW-08: moves only to the latest position while moves pile up", async () => {
    hover = shown
    await Promise.all([
      svc.moveHoverWindow({ top: 10, left: 200 }),
      svc.moveHoverWindow({ top: 20, left: 200 }),
      svc.moveHoverWindow({ top: 30, left: 200 }),
    ])
    expect(chrome.windows.update).toHaveBeenCalledTimes(1)
    expect(chrome.windows.update).toHaveBeenCalledWith(7, {
      top: 30,
      left: 200,
    })
  })

  it("HC-HW-05: turns the window into the kept one and closes the old one", async () => {
    hover = shown
    kept = { ...props, windowId: 3 }
    await svc.promoteHoverWindow(7)
    expect(kept).toEqual({
      windowId: 7,
      commandId: "cmd-1",
      option: { provider: "translate" },
      title: "Translate",
      selection: { text: "Bonjour", pageLang: "fr" },
    })
    expect(hover).toBeNull()
    expect(chrome.windows.remove).toHaveBeenCalledWith(3)

    // The kept window does not hide when the pointer leaves it.
    svc.onHoverWindowPointer("window", false)
    await pastDelay()
    expect(chrome.windows.remove).toHaveBeenCalledTimes(1)
  })

  it("HC-HW-12: hides after the window when the pointer goes back to the item and leaves", async () => {
    // On the window, then back on the item: the pointer is off the window.
    hover = shown
    svc.onHoverWindowPointer("anchor", false)
    svc.onHoverWindowPointer("window", true)
    svc.onHoverWindowPointer("anchor", true)
    svc.onHoverWindowPointer("anchor", false)
    await pastDelay()
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
  })

  it("HC-HW-13: records where the window is, once it changes", async () => {
    hover = shown
    const bounds = { top: 10, left: 20, width: 400, height: 300 }
    await svc.onHoverWindowBoundsChanged({ id: 7, ...bounds } as never)
    expect(hover).toMatchObject({ bounds })

    const set = vi.mocked((await import("../hoverWindow")).HoverWindowStore.set)
    set.mockClear()
    await svc.onHoverWindowBoundsChanged({ id: 7, ...bounds } as never)
    await svc.onHoverWindowBoundsChanged({ id: 8, ...bounds } as never)
    expect(set).not.toHaveBeenCalled()
  })

  it("HC-HW-10: forgets the window the user closed", async () => {
    hover = shown
    await svc.onHoverWindowRemoved(8)
    expect(hover).toEqual(shown)
    await svc.onHoverWindowRemoved(7)
    expect(hover).toBeNull()
  })

  it("HC-HW-11: clears the state when the window cannot be created", async () => {
    chrome.windows.create = vi.fn(async () => {
      throw new Error("no")
    }) as unknown as typeof chrome.windows.create
    await expect(svc.showHoverWindow(props)).rejects.toThrow("no")
    expect(hover).toBeNull()
  })

  it("HC-HW-14: takes the pointer off the item once it enters the window", async () => {
    // e.g. on macOS, where the item may not tell its leave.
    hover = shown
    await svc.showHoverWindow(props)
    svc.onHoverWindowPointer("window", true)
    svc.onHoverWindowPointer("window", false)
    await pastDelay()
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
  })

  it("HC-HW-15: postpones the hide while the window moves or resizes", async () => {
    hover = shown
    svc.onHoverWindowPointer("window", false)
    await vi.advanceTimersByTimeAsync(HOVER_WINDOW_HIDE_DELAY_MS - 100)
    await svc.onHoverWindowBoundsChanged({
      id: 7,
      top: 10,
      left: 20,
      width: 500,
      height: 300,
    } as never)
    await vi.advanceTimersByTimeAsync(200)
    expect(chrome.windows.remove).not.toHaveBeenCalled()
    await pastDelay()
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
  })

  describe("live resizing", () => {
    const resize = { windowId: 7, commandId: "cmd-1", width: 500, height: 350 }
    const save = vi.fn(async () => {})

    beforeEach(() => {
      hover = shown
      save.mockClear()
    })

    it("HC-HW-21: saves the latest size and postpones a pending hide", async () => {
      svc.onHoverWindowPointer("window", false)
      await vi.advanceTimersByTimeAsync(350)
      await svc.onHoverWindowResize(resize, save)
      await vi.advanceTimersByTimeAsync(150)
      await svc.onHoverWindowResize({ ...resize, width: 550 }, save)
      await vi.advanceTimersByTimeAsync(150)
      expect(save).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(50)
      expect(save).toHaveBeenCalledExactlyOnceWith("cmd-1", 550, 350)
      expect(chrome.windows.remove).not.toHaveBeenCalled()
      await pastDelay()
      expect(chrome.windows.remove).toHaveBeenCalledWith(7)
    })

    it("HC-HW-22: checkpoints a continuous drag and flushes on close", async () => {
      for (let i = 0; i < 10; i++) {
        await svc.onHoverWindowResize({ ...resize, width: 500 + i }, save)
        await vi.advanceTimersByTimeAsync(100)
      }
      expect(save).toHaveBeenCalledExactlyOnceWith("cmd-1", 509, 350)
      await svc.onHoverWindowResize({ ...resize, height: 410 }, save)
      await svc.hideHoverWindow(props.ownerId, "menu closed")
      expect(save).toHaveBeenLastCalledWith("cmd-1", 500, 410)
      await vi.advanceTimersByTimeAsync(1200)
      expect(save).toHaveBeenCalledTimes(2)
    })

    it("HC-HW-23: committed bounds supersede a pending size", async () => {
      await svc.onHoverWindowResize(resize, save)
      await svc.onHoverWindowBoundsChanged({
        id: 7,
        top: 10,
        left: 20,
        width: 520,
        height: 360,
      } as chrome.windows.Window)
      await vi.advanceTimersByTimeAsync(1200)
      expect(save).not.toHaveBeenCalled()
    })

    it("HC-HW-24: ignores reports from another window or a previous command", async () => {
      await svc.onHoverWindowResize({ ...resize, windowId: 8 }, save)
      await svc.onHoverWindowResize({ ...resize, commandId: "other" }, save)
      await vi.advanceTimersByTimeAsync(1200)
      expect(save).not.toHaveBeenCalled()
    })
  })

  it("HC-HW-16: does not start a hide when the window moves", async () => {
    hover = shown
    await svc.onHoverWindowBoundsChanged({
      id: 7,
      top: 10,
      left: 20,
      width: 500,
      height: 300,
    } as never)
    await pastDelay()
    expect(chrome.windows.remove).not.toHaveBeenCalled()
  })

  const pastFocusDelay = () =>
    vi.advanceTimersByTimeAsync(HOVER_WINDOW_FOCUS_CLOSE_DELAY_MS + 10)

  it("HC-HW-17: closes once another window takes the focus", async () => {
    hover = shown
    // The window itself, e.g. shown again for another item.
    svc.onHoverWindowFocusChanged(7)
    await pastFocusDelay()
    expect(chrome.windows.remove).not.toHaveBeenCalled()
    svc.onHoverWindowFocusChanged(1)
    await pastFocusDelay()
    expect(chrome.windows.remove).toHaveBeenCalledWith(7)
    expect(hover).toBeNull()
  })

  it("HC-HW-17-a: tells the closed state, to close the menu too", async () => {
    hover = { ...shown, ownerTabId: 3 }
    const onClosed = vi.fn()
    // The window itself: not closed, not told.
    svc.onHoverWindowFocusChanged(7, onClosed)
    await pastFocusDelay()
    expect(onClosed).not.toHaveBeenCalled()
    svc.onHoverWindowFocusChanged(1, onClosed)
    await pastFocusDelay()
    expect(onClosed).toHaveBeenCalledWith(
      expect.objectContaining({ windowId: 7, ownerTabId: 3 }),
    )
  })

  it("HC-HW-18: stays when the focus moves while the window is being created", async () => {
    // The new window takes the focus before its id is known.
    hover = { ...shown, windowId: null }
    svc.onHoverWindowFocusChanged(42)
    await pastFocusDelay()
    expect(chrome.windows.remove).not.toHaveBeenCalled()
    expect(hover).not.toBeNull()
  })

  it("HC-HW-19: stays when a click on the item gave the focus to the page", async () => {
    // The click gives the focus to the page, then shows the window again:
    // the window is reused, not closed and created again.
    hover = shown
    svc.onHoverWindowFocusChanged(1)
    await svc.showHoverWindow(props)
    await pastFocusDelay()
    expect(chrome.windows.remove).not.toHaveBeenCalled()
    expect(chrome.windows.create).not.toHaveBeenCalled()
  })

  it("HC-HW-20: stays when the focus comes back to the window", async () => {
    hover = shown
    svc.onHoverWindowFocusChanged(1)
    svc.onHoverWindowFocusChanged(7)
    await pastFocusDelay()
    expect(chrome.windows.remove).not.toHaveBeenCalled()
  })
})
