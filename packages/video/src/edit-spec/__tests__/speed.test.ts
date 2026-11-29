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

describe("speedPieces with pauses", () => {
  it("holds the recording at a pause, splitting the piece it falls in", () => {
    const pieces = speedPieces(0, 4, [], 30, [{ at: 1, duration: 0.5 }])
    expect(pieces).toEqual([
      { srcStart: 0, rate: 1, outStart: 0, outFrames: 30 },
      { srcStart: 30, rate: 0, outStart: 30, outFrames: 15 },
      { srcStart: 30, rate: 1, outStart: 45, outFrames: 90 },
    ])
  })

  it("pauses inside a fast-forwarded part and at the clip's ends", () => {
    const pieces = speedPieces(0, 4, [{ from: 1, to: 3, rate: 2 }], 30, [
      { at: 4, duration: 1 },
      { at: 2, duration: 1 },
      { at: 0, duration: 1 },
    ])
    expect(pieces.map((p) => [p.srcStart, p.rate, p.outFrames])).toEqual([
      [0, 0, 30],
      [0, 1, 30],
      [30, 2, 15],
      [60, 0, 30],
      [60, 2, 15],
      [90, 1, 30],
      [120, 0, 30],
    ])
    expect(piecesFrames(pieces)).toBe(180)
  })

  it("rejects a pause outside the clip", () => {
    expect(() => speedPieces(1, 3, [], 30, [{ at: 4, duration: 1 }])).toThrow(
      "pause at 4 is outside the clip (1–3)",
    )
  })

  it("maps the pause's time to the start of the pause", () => {
    const pieces = speedPieces(0, 4, [], 30, [{ at: 1, duration: 0.5 }])
    expect(outputFrameAt(pieces, 1, 30)).toBe(30)
    expect(outputFrameAt(pieces, 2, 30)).toBe(75)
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
