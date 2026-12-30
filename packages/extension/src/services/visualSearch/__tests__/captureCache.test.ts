import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  clearAllCaptures,
  clearTabCaptures,
  consumeCapture,
  getCapture,
  storeCapture,
} from "../captureCache"

const makeInput = (tabId: number) => ({
  tabId,
  blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
  width: 100,
  height: 80,
  region: { x: 10, y: 20, width: 100, height: 80 },
})

describe("visualSearch/captureCache", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearAllCaptures()
  })

  afterEach(() => {
    clearAllCaptures()
    vi.useRealTimers()
  })

  it("stores and retrieves a capture only for the matching tab", () => {
    const stored = storeCapture(makeInput(10))
    expect(getCapture(stored.captureId, 10)?.captureId).toBe(stored.captureId)
    expect(getCapture(stored.captureId, 99)).toBeNull()
  })

  it("replaces any prior stale capture for the same tab", () => {
    const first = storeCapture(makeInput(10))
    const second = storeCapture(makeInput(10))
    expect(getCapture(first.captureId, 10)).toBeNull()
    expect(getCapture(second.captureId, 10)?.captureId).toBe(second.captureId)
  })

  it("evicts captures automatically after TTL expires", () => {
    const stored = storeCapture(makeInput(10), 5_000)
    vi.advanceTimersByTime(4_999)
    expect(getCapture(stored.captureId, 10, 5_000)).not.toBeNull()
    vi.advanceTimersByTime(2)
    expect(getCapture(stored.captureId, 10, 5_000)).toBeNull()
  })

  it("consumes a capture once and returns null on repeat reads", () => {
    const stored = storeCapture(makeInput(10))
    expect(consumeCapture(stored.captureId, 10)?.captureId).toBe(
      stored.captureId,
    )
    expect(consumeCapture(stored.captureId, 10)).toBeNull()
  })

  it("clears captures for a specific tab without affecting other tabs", () => {
    const tabA = storeCapture(makeInput(1))
    const tabB = storeCapture(makeInput(2))
    clearTabCaptures(1)
    expect(getCapture(tabA.captureId, 1)).toBeNull()
    expect(getCapture(tabB.captureId, 2)).not.toBeNull()
  })

  it("returns null gracefully when capture is missing (e.g. after SW restart)", () => {
    expect(getCapture("vs-capture-missing", 10)).toBeNull()
    expect(consumeCapture("vs-capture-missing", 10)).toBeNull()
  })
})
