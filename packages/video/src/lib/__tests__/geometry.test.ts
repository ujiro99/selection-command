import { describe, expect, it } from "vitest"
import { pointIn, unionRect, zoomToFit } from "../geometry"

describe("pointIn", () => {
  it("returns the center by default", () => {
    expect(pointIn({ x: 10, y: 20, width: 100, height: 40 })).toEqual({
      x: 60,
      y: 40,
    })
  })
})

describe("unionRect", () => {
  it("contains all rects", () => {
    expect(
      unionRect(
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 20, y: 5, width: 10, height: 20 },
      ),
    ).toEqual({ x: 0, y: 0, width: 30, height: 25 })
  })
})

describe("zoomToFit", () => {
  it("is limited by the tighter side", () => {
    expect(zoomToFit({ x: 0, y: 0, width: 960, height: 270 }, 1920, 1080)).toBe(
      2,
    )
    expect(
      zoomToFit({ x: 0, y: 0, width: 900, height: 500 }, 1920, 1080, 50),
    ).toBe(1.8)
  })
})
