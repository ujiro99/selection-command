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
  // Elapsed time (ms) at which the indicator appears.
  const showAt = (duration: number) =>
    (calcIndicatorThreshold(duration) / 100) * duration

  it("DLC-04: shows the indicator 100ms later than 40% of the hold", () => {
    expect(showAt(300)).toBeCloseTo(220)
    expect(showAt(500)).toBeCloseTo(300)
  })

  it("DLC-05: keeps the indicator hidden for an ordinary click", () => {
    // A click lasting up to 150ms must not reach the threshold.
    expect(showAt(300)).toBeGreaterThan(150)
  })

  it("DLC-06: caps the threshold at 90% for a short hold", () => {
    expect(calcIndicatorThreshold(200)).toBeCloseTo(90)
    expect(calcIndicatorThreshold(150)).toBeCloseTo(90)
    expect(calcIndicatorThreshold(50)).toBeCloseTo(90)
  })

  it("DLC-07: keeps the threshold below 100% for any hold duration", () => {
    for (const duration of [50, 100, 160, 170, 250, 300, 1000]) {
      expect(calcIndicatorThreshold(duration)).toBeLessThan(100)
    }
  })
})
