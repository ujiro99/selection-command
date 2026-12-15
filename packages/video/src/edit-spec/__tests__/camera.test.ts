import { describe, expect, it } from "vitest"
import {
  FULL_VIEW,
  cameraViewAt,
  clampView,
  shotView,
  viewLayout,
  type CameraKey,
} from "../camera"

const out = { width: 1440, height: 1080 }
/** 2x the output, as the recording guideline says. */
const rec = { width: 2880, height: 2160 }

describe("shotView", () => {
  it("takes zoom + center as is", () => {
    expect(shotView({ t: 0, zoom: 2, center: [0.3, 0.4] }, rec, out)).toEqual({
      zoom: 2,
      cx: 0.3,
      cy: 0.4,
    })
  })

  it("fits a region, widened to the output's aspect", () => {
    // Half the width, a quarter of the height: the width decides.
    expect(shotView({ t: 0, region: [0, 0, 0.5, 0.25] }, rec, out)).toEqual({
      zoom: 2,
      cx: 0.25,
      cy: 0.125,
    })
  })

  it("fits a region of a recording with another aspect", () => {
    // 16:9 recording in a 4:3 output: zoom 1 shows it letterboxed.
    const wide = { width: 1920, height: 1080 }
    const view = shotView({ t: 0, region: [0.25, 0, 0.5, 1] }, wide, out)
    // The width alone would allow zoom 2, but the full height must stay
    // visible: 1080 / (1080 * 0.75) = 4/3.
    expect(view.zoom).toBeCloseTo(4 / 3)
  })
})

describe("clampView", () => {
  it("keeps the view inside the recording", () => {
    // At zoom 2, half of the recording is visible: center in 0.25..0.75.
    expect(clampView({ zoom: 2, cx: 0.1, cy: 0.9 }, rec, out)).toEqual({
      zoom: 2,
      cx: 0.25,
      cy: 0.75,
    })
  })

  it("does not zoom out beyond the whole recording", () => {
    expect(clampView({ zoom: 0.5, cx: 0.2, cy: 0.2 }, rec, out)).toEqual(
      FULL_VIEW,
    )
  })
})

describe("cameraViewAt", () => {
  const keys: CameraKey[] = [
    {
      frame: 0,
      moveFrames: 0,
      easing: "linear",
      shot: { t: 0, zoom: 2, center: [0.5, 0.5] },
    },
    {
      frame: 30,
      moveFrames: 10,
      easing: "linear",
      shot: { t: 1, zoom: 4, center: [0.5, 0.5] },
    },
  ]

  it("shows the whole recording before the first shot", () => {
    const late = [{ ...keys[0], frame: 10 }]
    expect(cameraViewAt(late, 5, rec, out)).toEqual(FULL_VIEW)
  })

  it("cuts and holds", () => {
    expect(cameraViewAt(keys, 0, rec, out).zoom).toBe(2)
    expect(cameraViewAt(keys, 29, rec, out).zoom).toBe(2)
  })

  it("moves over moveFrames, zooming at a constant ratio", () => {
    // Halfway from 2 to 4 is sqrt(2 * 4).
    expect(cameraViewAt(keys, 35, rec, out).zoom).toBeCloseTo(Math.sqrt(8))
    expect(cameraViewAt(keys, 40, rec, out).zoom).toBe(4)
  })

  it("starts a shot from where the previous move is", () => {
    const interrupted: CameraKey[] = [
      ...keys,
      {
        frame: 35,
        moveFrames: 10,
        easing: "linear",
        shot: { t: 1.2, zoom: 2, center: [0.5, 0.5] },
      },
    ]
    expect(cameraViewAt(interrupted, 35, rec, out).zoom).toBeCloseTo(
      Math.sqrt(8),
    )
    expect(cameraViewAt(interrupted, 45, rec, out).zoom).toBe(2)
  })
})

describe("viewLayout", () => {
  it("places the recording so the view's center is at the output's", () => {
    expect(viewLayout({ zoom: 2, cx: 0.25, cy: 0.25 }, rec, out)).toEqual({
      left: 0,
      top: 0,
      width: 2880,
      height: 2160,
    })
  })
})
