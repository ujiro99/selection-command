import { describe, it, expect, beforeEach, afterEach } from "vitest"
import { POPUP_DISABLED_ATTR } from "@/const"
import { __test } from "../useDetectLinkCommand"

const { isTargetEvent, calcIndicatorThreshold } = __test

const createEvent = (target: Element): MouseEvent => {
  const e = new MouseEvent("mousedown", { button: 0, bubbles: true })
  Object.defineProperty(e, "target", { value: target })
  return e
}

describe("useDetectLinkCommand isTargetEvent", () => {
  beforeEach(() => {
    // jsdom does not implement elementsFromPoint.
    document.elementsFromPoint = () => []
  })

  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("DLC-01: returns true for a link outside a disabled area", () => {
    document.body.innerHTML = `<a id="link" href="https://example.com">link</a>`
    const e = createEvent(document.getElementById("link")!)
    expect(isTargetEvent(e)).toBe(true)
  })

  it("DLC-02: returns false for a link inside a disabled area", () => {
    document.body.innerHTML = `
      <div ${POPUP_DISABLED_ATTR}>
        <a id="link" href="https://example.com">link</a>
      </div>
    `
    const e = createEvent(document.getElementById("link")!)
    expect(isTargetEvent(e)).toBe(false)
  })

  it("DLC-03: returns false for a button inside a disabled area", () => {
    document.body.innerHTML = `
      <div ${POPUP_DISABLED_ATTR}><button id="btn">btn</button></div>
    `
    const e = createEvent(document.getElementById("btn")!)
    expect(isTargetEvent(e)).toBe(false)
  })
})

describe("useDetectLinkCommand calcIndicatorThreshold", () => {
  // Elapsed time (ms) at which progress reaches the threshold. The hook
  // updates progress in steps of 5%, so the indicator actually appears at
  // the first step above this time.
  const showAt = (duration: number) =>
    (calcIndicatorThreshold(duration) / 100) * duration

  it("DLC-04: puts the threshold 100ms later than 40% of the hold", () => {
    expect(showAt(300)).toBeCloseTo(220)
    expect(showAt(500)).toBeCloseTo(300)
  })

  it("DLC-05: keeps the indicator hidden for an ordinary click", () => {
    // A click lasting up to 150ms must not reach the threshold.
    expect(showAt(300)).toBeGreaterThan(150)
  })

  it("DLC-06: keeps the indicator visible for at least 50ms before the hold completes", () => {
    expect(showAt(200)).toBeCloseTo(150)
    expect(showAt(150)).toBeCloseTo(100)
    expect(showAt(100)).toBeCloseTo(50)
    for (const duration of [50, 100, 150, 200, 250, 300, 500, 1000]) {
      expect(duration - showAt(duration)).toBeGreaterThanOrEqual(50 - 1e-9)
    }
  })

  it("DLC-07: keeps the threshold within 0-100% for any hold duration", () => {
    for (const duration of [10, 50, 100, 160, 170, 250, 300, 1000]) {
      expect(calcIndicatorThreshold(duration)).toBeLessThan(100)
      expect(calcIndicatorThreshold(duration)).toBeGreaterThanOrEqual(0)
    }
  })
})
