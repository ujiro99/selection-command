import { describe, expect, it } from "vitest"
import { progress, sec } from "../timeline"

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
