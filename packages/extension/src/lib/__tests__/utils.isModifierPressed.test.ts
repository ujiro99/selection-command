import { describe, it, expect, afterEach, vi } from "vitest"
import { isModifierPressed } from "../utils"
import { KEYBOARD } from "@/const"

const mouseUp = (init: MouseEventInit) => new MouseEvent("mouseup", init)

const setUserAgent = (ua: string) => {
  vi.stubGlobal("navigator", { userAgent: ua })
}

describe("isModifierPressed", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("IMP-01: matches each key with its own modifier", () => {
    expect(isModifierPressed(KEYBOARD.SHIFT, mouseUp({ shiftKey: true }))).toBe(
      true,
    )
    expect(isModifierPressed(KEYBOARD.ALT, mouseUp({ altKey: true }))).toBe(
      true,
    )
    expect(isModifierPressed(KEYBOARD.CTRL, mouseUp({ ctrlKey: true }))).toBe(
      true,
    )
    expect(isModifierPressed(KEYBOARD.META, mouseUp({ metaKey: true }))).toBe(
      true,
    )
  })

  it("IMP-02: returns false when another modifier is pressed", () => {
    expect(isModifierPressed(KEYBOARD.SHIFT, mouseUp({ altKey: true }))).toBe(
      false,
    )
    expect(isModifierPressed(KEYBOARD.ALT, mouseUp({}))).toBe(false)
  })

  it("IMP-03: returns false when no key is set", () => {
    expect(isModifierPressed(undefined, mouseUp({ shiftKey: true }))).toBe(
      false,
    )
  })

  it("IMP-04: CTRL matches the Command key on Mac only", () => {
    setUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")
    expect(isModifierPressed(KEYBOARD.CTRL, mouseUp({ metaKey: true }))).toBe(
      true,
    )
    setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
    expect(isModifierPressed(KEYBOARD.CTRL, mouseUp({ metaKey: true }))).toBe(
      false,
    )
  })
})
