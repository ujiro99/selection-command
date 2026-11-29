import { describe, expect, it } from "vitest"
import { resolveEditSpec, resolvePreset } from "../resolve"
import type { EditSpec } from "../schema"

const output = { width: 1440, height: 1080, fps: 30 }

function spec(timeline: EditSpec["timeline"], extra?: Partial<EditSpec>) {
  return { version: 1, output, timeline, ...extra } satisfies EditSpec
}

const clip = {
  type: "clip",
  src: "recordings/a.mp4",
  in: 0.5,
  out: 8,
} as const

describe("resolvePreset", () => {
  it("uses lp-intro when no preset is given", () => {
    expect(resolvePreset(spec([clip])).titleCard.duration).toBe(1.1)
  })

  it("applies defaults on top of the preset, per group", () => {
    const p = resolvePreset(
      spec([clip], { defaults: { titleCard: { duration: 2 } } }),
    )
    expect(p.titleCard.duration).toBe(2)
    // Other values of the same group are kept.
    expect(p.titleCard.enter.type).toBe("fadeThrough")
  })
})

describe("resolveEditSpec", () => {
  it("lays out title card -> clip -> end card with lp-intro timing", () => {
    const edit = resolveEditSpec(
      spec([
        { type: "titleCard", index: 1, title: "Search" },
        { ...clip, holdEnd: 0.5 },
        { type: "endCard" },
      ]),
    )
    // First item fades in from white with the title card's `in` (0.2s).
    expect(edit.fadeInFrames).toBe(6)
    // Title: still 1.1s + fade-in 0.2s + crossfade to the clip 0.4s.
    expect(edit.items[0].frames).toBe(33 + 6 + 12)
    expect(edit.items[0].enter.type).toBe("cut")
    // Clip: 0.5s..8s played, then held 0.5s.
    expect(edit.items[1]).toMatchObject({
      type: "clip",
      trimBefore: 15,
      playFrames: 225,
      holdFrames: 15,
      frames: 240,
      enter: { type: "crossfade", frames: 12 },
    })
    // End card: still 1.6s + fade-through 0.4s + 0.8s.
    expect(edit.items[2]).toMatchObject({
      frames: 48 + 36,
      enter: { type: "fadeThrough", outFrames: 12, inFrames: 24 },
    })
    // Transitions overlap the items around them.
    expect(edit.durationInFrames).toBe(51 + 240 + 84 - 12 - 36)
  })

  it("starts with a crossfade-length fade-in when the first item is a clip", () => {
    const edit = resolveEditSpec(spec([clip]))
    expect(edit.fadeInFrames).toBe(12)
    // A clip's length doesn't grow with its transitions.
    expect(edit.durationInFrames).toBe(225)
  })

  it("treats zero-length transitions as cuts", () => {
    const edit = resolveEditSpec(
      spec([
        { type: "titleCard", title: "A" },
        { ...clip, enter: { type: "crossfade", duration: 0 } },
      ]),
    )
    expect(edit.items[1].enter).toEqual({ type: "cut", frames: 0 })
  })

  it("uses output.background", () => {
    const edit = resolveEditSpec(
      spec([clip], { output: { ...output, background: "#000" } }),
    )
    expect(edit.background).toBe("#000")
  })

  it("warns about camera / speed / clicks, which are not rendered yet", () => {
    const edit = resolveEditSpec(
      spec([{ ...clip, camera: [{ t: 1, full: true }] }]),
    )
    expect(edit.warnings).toEqual([
      "timeline[0] (clip): camera is not rendered yet",
    ])
  })

  it("rejects scene items", () => {
    expect(() =>
      resolveEditSpec(spec([{ type: "scene", id: "google-search-demo" }])),
    ).toThrow("timeline[0] (scene): scene is not supported yet")
  })

  it("rejects a clip that is shorter than one frame", () => {
    expect(() =>
      resolveEditSpec(spec([{ ...clip, in: 1, out: 1.01 }])),
    ).toThrow("in and out are too close")
  })

  it("rejects a transition longer than the items it joins", () => {
    expect(() =>
      resolveEditSpec(
        spec([
          { ...clip, in: 0, out: 0.2 },
          { ...clip, enter: { type: "crossfade", duration: 1 } },
        ]),
      ),
    ).toThrow("timeline[1] (clip): the transition (30 frames) is longer")
  })
})
