import { describe, expect, it } from "vitest"
import { outputFrameAt, piecesFrames, speedPieces } from "../speed"

describe("speedPieces", () => {
  it("plays the whole clip at rate 1 without segments", () => {
    expect(speedPieces(1, 3, [], 30)).toEqual([
      { srcStart: 30, rate: 1, outStart: 0, outFrames: 60 },
    ])
  })

  it("splits the clip around fast-forwarded parts, in any order", () => {
    const pieces = speedPieces(
      0,
      10,
      [
        { from: 6, to: 8, rate: 4 },
        { from: 1, to: 3, rate: 2 },
      ],
      30,
    )
    expect(pieces).toEqual([
      { srcStart: 0, rate: 1, outStart: 0, outFrames: 30 },
      { srcStart: 30, rate: 2, outStart: 30, outFrames: 30 },
      { srcStart: 90, rate: 1, outStart: 60, outFrames: 90 },
      { srcStart: 180, rate: 4, outStart: 150, outFrames: 15 },
      { srcStart: 240, rate: 1, outStart: 165, outFrames: 60 },
    ])
    expect(piecesFrames(pieces)).toBe(225)
  })

  it("rounds the cumulative time, so the total doesn't drift", () => {
    const pieces = speedPieces(
      0,
      3,
      [
        { from: 0, to: 1, rate: 3 },
        { from: 1, to: 2, rate: 3 },
        { from: 2, to: 3, rate: 3 },
      ],
      30,
    )
    expect(piecesFrames(pieces)).toBe(30)
  })

  it("rejects overlapping segments", () => {
    expect(() =>
      speedPieces(
        0,
        10,
        [
          { from: 1, to: 4, rate: 2 },
          { from: 3, to: 5, rate: 2 },
        ],
        30,
      ),
    ).toThrow("speed 3–5 overlaps another segment")
  })
})

describe("outputFrameAt", () => {
  const pieces = speedPieces(1, 9, [{ from: 3, to: 7, rate: 2 }], 30)

  it("maps the recording's time to the output's", () => {
    expect(outputFrameAt(pieces, 2, 30)).toBe(30)
    // 2s at rate 1, then 2s of recording at x2 = 1s.
    expect(outputFrameAt(pieces, 5, 30)).toBe(90)
    expect(outputFrameAt(pieces, 8, 30)).toBe(150)
  })

  it("clamps to the clip", () => {
    expect(outputFrameAt(pieces, 0, 30)).toBe(0)
    expect(outputFrameAt(pieces, 20, 30)).toBe(piecesFrames(pieces))
  })
})
