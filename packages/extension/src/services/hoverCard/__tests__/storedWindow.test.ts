import { describe, it, expect, vi } from "vitest"
import { placeWithinScreen } from "../storedWindow"

vi.mock("@/services/screen", () => ({
  getScreenSize: vi.fn(async () => ({
    width: 1920,
    height: 1080,
    left: 100,
    top: 50,
  })),
}))

describe("placeWithinScreen", () => {
  it("HC-SW-01: keeps a window that fits where it is", async () => {
    expect(await placeWithinScreen(300, 400, 420, 320)).toEqual({
      top: 300,
      left: 400,
    })
  })

  it("HC-SW-02: keeps a window past the top or left edge along that edge", async () => {
    // e.g. the menu item scrolled above the screen.
    expect(await placeWithinScreen(-2000, -500, 420, 320)).toEqual({
      top: 50,
      left: 100,
    })
  })

  it("HC-SW-03: keeps a window past the bottom or right edge along that edge", async () => {
    expect(await placeWithinScreen(5000, 3000, 420, 320)).toEqual({
      top: 50 + 1080 - 320,
      left: 100 + 1920 - 420,
    })
  })

  it("HC-SW-04: puts a window larger than the screen at its start", async () => {
    expect(await placeWithinScreen(500, 500, 2500, 1500)).toEqual({
      top: 50,
      left: 100,
    })
  })
})
