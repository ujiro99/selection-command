import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  REGION_OVERLAY_ID,
  cancelActiveRegionSelection,
  startRegionSelection,
} from "../regionOverlay"

const dispatchPointer = (
  target: EventTarget,
  type: string,
  init: { clientX?: number; clientY?: number; button?: number } = {},
) => {
  const ev = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(ev, {
    clientX: { value: init.clientX ?? 0 },
    clientY: { value: init.clientY ?? 0 },
    button: { value: init.button ?? 0 },
    pointerId: { value: 1 },
  })
  target.dispatchEvent(ev)
}

describe("visualSearch/regionOverlay", () => {
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })
  })

  afterEach(() => {
    cancelActiveRegionSelection()
    document.getElementById(REGION_OVERLAY_ID)?.remove()
    vi.unstubAllGlobals()
  })

  it("removes overlay before resolving selected drag rect", async () => {
    const promise = startRegionSelection()
    const overlay = document.getElementById(REGION_OVERLAY_ID)
    expect(overlay).not.toBeNull()

    dispatchPointer(overlay!, "pointerdown", { clientX: 120, clientY: 140 })
    dispatchPointer(overlay!, "pointermove", { clientX: 20, clientY: 40 })
    dispatchPointer(overlay!, "pointerup", { clientX: 20, clientY: 40 })

    expect(document.getElementById(REGION_OVERLAY_ID)).toBeNull()
    const result = await promise
    expect(result?.region).toEqual({ x: 20, y: 40, width: 100, height: 100 })
  })

  it("cancels cleanly on Escape and removes overlay", async () => {
    const promise = startRegionSelection()
    expect(document.getElementById(REGION_OVERLAY_ID)).not.toBeNull()

    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
    )

    expect(await promise).toBeNull()
    expect(document.getElementById(REGION_OVERLAY_ID)).toBeNull()
  })

  it("cancels cleanly on tiny drags below minimum size", async () => {
    const promise = startRegionSelection()
    const overlay = document.getElementById(REGION_OVERLAY_ID)!

    dispatchPointer(overlay, "pointerdown", { clientX: 50, clientY: 50 })
    dispatchPointer(overlay, "pointerup", { clientX: 53, clientY: 52 })

    expect(await promise).toBeNull()
    expect(document.getElementById(REGION_OVERLAY_ID)).toBeNull()
  })

  it("toggling an active overlay cancels the previous session", async () => {
    const first = startRegionSelection()
    const second = startRegionSelection()

    expect(await first).toBeNull()
    expect(await second).toBeNull()
    expect(document.getElementById(REGION_OVERLAY_ID)).toBeNull()
  })
})
