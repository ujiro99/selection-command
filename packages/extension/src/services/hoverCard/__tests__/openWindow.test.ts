import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const send = vi.fn()
const getZoom = vi.fn(async () => 1)
vi.mock("@/services/ipc", () => ({
  Ipc: {
    send: (...args: unknown[]) => send(...args),
    getZoom: () => getZoom(),
  },
  ServiceWorkerCommand: {
    openHoverCardWindow: "openHoverCardWindow",
    showHoverWindow: "showHoverWindow",
    moveHoverWindow: "moveHoverWindow",
  },
}))

import {
  openHoverCardWindow,
  showHoverWindow,
  moveHoverWindow,
  isNearWindow,
} from "../openWindow"
import { HOVER_WINDOW_GAP, HOVER_WINDOW_MARGIN } from "../hoverWindow"
import { HOVER_CARD_WINDOW_HEIGHT, HOVER_CARD_WINDOW_WIDTH } from "../window"
import { HoverCard } from "@/action/hoverCard"
import { OPEN_MODE } from "@/const"
import type { HoverCardCommand } from "@/types"

const command = {
  id: "cmd-1",
  title: "Translate",
  openMode: OPEN_MODE.HOVER_CARD,
  hoverCardOption: { provider: "translate" },
  popupOption: { width: 500, height: 400 },
} as unknown as HoverCardCommand

describe("openHoverCardWindow", () => {
  beforeEach(() => {
    send.mockReset()
    getZoom.mockResolvedValue(1)
    vi.stubGlobal("screenX", 100)
    vi.stubGlobal("screenY", 50)
    vi.stubGlobal("outerHeight", 900)
    vi.stubGlobal("innerHeight", 800)
  })

  it("HC-OW-01: places the window content where the card was", async () => {
    await openHoverCardWindow(command, "Bonjour", { x: 200, y: 300 })
    const [name, props] = send.mock.calls[0]
    expect(name).toBe("openHoverCardWindow")
    // Page offset + browser UI (100) - the window's title bar (28).
    expect(props).toMatchObject({
      commandId: "cmd-1",
      selection: { text: "Bonjour", pageLang: "", blocks: undefined },
      left: 300,
      top: 50 + 100 + 300 - 28,
      width: 500,
      height: 400,
    })
  })

  it("HC-OW-02: a command run from the context menu or a shortcut opens the window", async () => {
    await HoverCard.execute({
      command,
      selectionText: "Hola",
      position: { x: 10, y: 20 },
    } as never)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][1]).toMatchObject({
      selection: { text: "Hola" },
      left: 110,
    })
  })
})

describe("hover window position", () => {
  // The page starts at the screen's y 150: 50 + the browser UI (100).
  const pageTop = 150
  const anchorAt = (top: number) =>
    ({ top, bottom: top + 30, left: 40 }) as DOMRect

  beforeEach(() => {
    send.mockReset()
    getZoom.mockResolvedValue(1)
    vi.stubGlobal("screenX", 100)
    vi.stubGlobal("screenY", 50)
    vi.stubGlobal("outerHeight", 900)
    vi.stubGlobal("innerHeight", 800)
    vi.stubGlobal("screen", { availTop: 0 })
  })

  const show = async (anchor: DOMRect, cmd = command) => {
    await showHoverWindow(cmd, "Bonjour", anchor, "item-1")
    return send.mock.calls[0][1]
  }

  it("HC-OW-03: places the window above the item, with the item's size", async () => {
    expect(await show(anchorAt(600))).toMatchObject({
      top: pageTop + 600 - HOVER_WINDOW_GAP - 400,
      left: 100 + 40,
      width: 500,
      height: 400,
      ownerId: "item-1",
    })
  })

  it("HC-OW-04: places the window below the item without room above", async () => {
    expect(await show(anchorAt(100))).toMatchObject({
      top: pageTop + 130 + HOVER_WINDOW_GAP,
    })
  })

  it("HC-OW-05: uses the default size when the command has none", async () => {
    const props = await show(anchorAt(600), {
      ...command,
      popupOption: undefined,
    } as HoverCardCommand)
    expect(props).toMatchObject({
      width: HOVER_CARD_WINDOW_WIDTH,
      height: HOVER_CARD_WINDOW_HEIGHT,
      top: pageTop + 600 - HOVER_WINDOW_GAP - HOVER_CARD_WINDOW_HEIGHT,
    })
  })

  it("HC-OW-06: moves the window with the item, at the same place", async () => {
    await show(anchorAt(0))
    send.mockReset()
    moveHoverWindow(command, anchorAt(600))
    expect(send.mock.calls[0]).toEqual([
      "moveHoverWindow",
      { top: pageTop + 600 - HOVER_WINDOW_GAP - 400, left: 140 },
    ])
  })

  describe("with the page zoomed", () => {
    // At 150%, the page is 800 / 1.5 CSS pixels high, and its top is still
    // at the screen's y 150.
    beforeEach(() => {
      getZoom.mockResolvedValue(1.5)
      vi.stubGlobal("innerHeight", 800 / 1.5)
    })

    it("HC-OW-09: places the window by the item's place on the screen", async () => {
      expect(await show(anchorAt(600))).toMatchObject({
        top: pageTop + 600 * 1.5 - HOVER_WINDOW_GAP - 400,
        left: 100 + 40 * 1.5,
      })
    })

    it("HC-OW-10: moves the window with the zoom read on show", async () => {
      await show(anchorAt(600))
      send.mockReset()
      moveHoverWindow(command, anchorAt(500))
      expect(send.mock.calls[0][1]).toEqual({
        top: pageTop + 500 * 1.5 - HOVER_WINDOW_GAP - 400,
        left: 100 + 40 * 1.5,
      })
    })

    it("HC-OW-11: places the kept window by the screen too", async () => {
      await openHoverCardWindow(command, "Bonjour", { x: 200, y: 300 })
      expect(send.mock.calls[0][1]).toMatchObject({
        left: 100 + 200 * 1.5,
        top: pageTop + 300 * 1.5 - 28,
      })
    })
  })

  describe("with the page pinch zoomed", () => {
    // The visual viewport shows the layout viewport from (100, 200), at 2x.
    beforeEach(() => {
      vi.stubGlobal("visualViewport", {
        scale: 2,
        offsetLeft: 100,
        offsetTop: 200,
      })
    })
    afterEach(() => {
      vi.stubGlobal("visualViewport", undefined)
    })

    it("HC-OW-12: places the window by the item's place on the screen", async () => {
      expect(await show(anchorAt(600))).toMatchObject({
        top: pageTop + (600 - 200) * 2 - HOVER_WINDOW_GAP - 400,
        left: 100 + (40 - 100) * 2,
      })
    })
  })
})

describe("isNearWindow", () => {
  const bounds = { top: 100, left: 200, width: 400, height: 300 }
  const m = HOVER_WINDOW_MARGIN

  it("HC-OW-07: counts the window and the margin around it", () => {
    expect(isNearWindow(bounds, 300, 200)).toBe(true)
    expect(isNearWindow(bounds, 200 - m, 100 - m)).toBe(true)
    expect(isNearWindow(bounds, 600 + m, 400 + m)).toBe(true)
  })

  it("HC-OW-08: does not count the page beyond the margin", () => {
    expect(isNearWindow(bounds, 200 - m - 1, 200)).toBe(false)
    expect(isNearWindow(bounds, 300, 400 + m + 1)).toBe(false)
  })
})
