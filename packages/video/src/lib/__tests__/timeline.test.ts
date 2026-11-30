import { describe, expect, it } from "vitest"
import { progress, sec, timeline, track, trackPoint } from "../timeline"

const linear = (t: number) => t

describe("sec", () => {
  it("converts seconds to whole frames", () => {
    expect(sec(1, 30)).toBe(30)
    expect(sec(0.25, 30)).toBe(8)
  })
})

describe("progress", () => {
  it("clamps before the start and after the end", () => {
    expect(progress(0, 10, 10, linear)).toBe(0)
    expect(progress(15, 10, 10, linear)).toBe(0.5)
    expect(progress(30, 10, 10, linear)).toBe(1)
  })

  it("treats a zero duration as a step", () => {
    expect(progress(9, 10, 0)).toBe(0)
    expect(progress(10, 10, 0)).toBe(1)
  })
})

describe("track", () => {
  const keys = [
    { frame: 0, value: 0 },
    { frame: 10, value: 100, easing: linear },
    { frame: 20, value: 50, easing: linear },
  ]

  it("holds the first and last values", () => {
    expect(track(-5, keys)).toBe(0)
    expect(track(25, keys)).toBe(50)
  })

  it("interpolates each segment", () => {
    expect(track(5, keys)).toBe(50)
    expect(track(15, keys)).toBe(75)
  })

  it("accepts unsorted keyframes", () => {
    expect(track(5, [keys[2], keys[0], keys[1]])).toBe(50)
  })

  it("throws without keyframes", () => {
    expect(() => track(0, [])).toThrow()
  })
})

describe("trackPoint", () => {
  it("interpolates x and y", () => {
    const p = trackPoint(5, [
      { frame: 0, value: { x: 0, y: 0 } },
      { frame: 10, value: { x: 10, y: 20 }, easing: linear },
    ])
    expect(p).toEqual({ x: 5, y: 10 })
  })
})

describe("timeline", () => {
  it("lays out beats sequentially and skips pauses", () => {
    const t = timeline([
      ["intro", 30],
      ["_", 10],
      ["select", 20],
    ])
    expect(t.intro).toEqual({ start: 0, end: 30, duration: 30 })
    expect(t.select).toEqual({ start: 40, end: 60, duration: 20 })
    expect(t.total).toBe(60)
    expect("_" in t).toBe(false)
  })

  it("rejects the reserved name 'total'", () => {
    expect(() => timeline([["total", 1]])).toThrow()
  })

  it("accepts names that exist on Object.prototype", () => {
    expect(timeline([["toString", 5]]).toString).toEqual({
      start: 0,
      end: 5,
      duration: 5,
    })
  })

  it("rejects duplicated names", () => {
    expect(() =>
      timeline([
        ["a", 1],
        ["a", 1],
      ]),
    ).toThrow()
  })
})
