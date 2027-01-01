import { describe, it, expect } from "vitest"
import {
  MIN_REGION_SIZE_PX,
  computeCropRect,
  isRegionValid,
  normalizeDragRect,
} from "../geometry"

describe("visualSearch/geometry", () => {
  it("normalizes drag rectangles in any direction", () => {
    expect(normalizeDragRect(100, 200, 40, 80)).toEqual({
      x: 40,
      y: 80,
      width: 60,
      height: 120,
    })
    expect(normalizeDragRect(10, 20, 110, 70)).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    })
  })

  it("validates minimum region size and finite numbers", () => {
    expect(
      isRegionValid({ x: 0, y: 0, width: MIN_REGION_SIZE_PX, height: 10 }),
    ).toBe(true)
    expect(
      isRegionValid({ x: 0, y: 0, width: MIN_REGION_SIZE_PX - 1, height: 20 }),
    ).toBe(false)
    expect(isRegionValid({ x: NaN, y: 0, width: 50, height: 50 })).toBe(false)
  })

  it("scales accurately at 2x HiDPI", () => {
    const crop = computeCropRect(
      { x: 10, y: 20, width: 100, height: 50 },
      { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 2 },
      2000,
      1600,
    )
    expect(crop).toEqual({ sx: 20, sy: 40, sw: 200, sh: 100 })
  })

  it("maps accurately under browser zoom (bitmap ratio != dpr)", () => {
    // Example: 125% zoom on 1x display -> CSS viewport 800x600 maps to 1000x750 bitmap
    const crop = computeCropRect(
      { x: 80, y: 60, width: 160, height: 120 },
      { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1.25 },
      1000,
      750,
    )
    expect(crop).toEqual({ sx: 100, sy: 75, sw: 200, sh: 150 })
  })

  it("clamps regions extending outside bitmap bounds", () => {
    const crop = computeCropRect(
      { x: -10, y: 790, width: 100, height: 50 },
      { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
      1000,
      800,
    )
    expect(crop).toEqual({ sx: 0, sy: 790, sw: 90, sh: 10 })
  })

  it("returns null when fully out of bounds or viewport is invalid", () => {
    expect(
      computeCropRect(
        { x: 1200, y: 0, width: 50, height: 50 },
        { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
        1000,
        800,
      ),
    ).toBeNull()
    expect(
      computeCropRect(
        { x: 10, y: 10, width: 50, height: 50 },
        { innerWidth: 0, innerHeight: 800, devicePixelRatio: 1 },
        1000,
        800,
      ),
    ).toBeNull()
  })
})
