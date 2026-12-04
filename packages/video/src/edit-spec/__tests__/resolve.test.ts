import { describe, expect, it } from "vitest"
import { itemStartFrames, resolveEditSpec, resolvePreset } from "../resolve"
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
    expect(resolvePreset(spec([clip])).titleCard.duration).toBe(1.8)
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
    // Title: still 1.8s + fade-in 0.2s + crossfade to the clip 0.4s.
    expect(edit.items[0].frames).toBe(54 + 6 + 12)
    expect(edit.items[0].enter.type).toBe("cut")
    // Clip: 0.5s..8s played, then held 0.5s + the fade-through to the
    // end card (1.2s), so the 0.5s hold isn't hidden by it.
    expect(edit.items[1]).toMatchObject({
      type: "clip",
      pieces: [{ srcStart: 15, rate: 1, outStart: 0, outFrames: 225 }],
      playFrames: 225,
      holdSrcFrame: 239,
      holdFrames: 15 + 36,
      frames: 225 + 15 + 36,
      enter: { type: "crossfade", frames: 12 },
    })
    // End card: still 1.6s + fade-through 0.4s + 0.8s.
    expect(edit.items[2]).toMatchObject({
      frames: 48 + 36,
      enter: { type: "fadeThrough", outFrames: 12, inFrames: 24 },
    })
    // Transitions overlap the items around them.
    expect(edit.durationInFrames).toBe(72 + 276 + 84 - 12 - 36)
  })

  it("starts with a crossfade-length fade-in when the first item is a clip", () => {
    const edit = resolveEditSpec(spec([clip]))
    expect(edit.fadeInFrames).toBe(12)
    // A clip's length doesn't grow with its transitions.
    expect(edit.durationInFrames).toBe(225)
  })

  it("overlaps the recording with the next transition when there is no hold", () => {
    const edit = resolveEditSpec(spec([clip, { type: "endCard" }]))
    expect(edit.items[0]).toMatchObject({ holdFrames: 0, frames: 225 })
  })

  it("adds no transition to the hold of the last item", () => {
    const edit = resolveEditSpec(spec([{ ...clip, holdEnd: 1 }]))
    expect(edit.items[0]).toMatchObject({ holdFrames: 30, frames: 255 })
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

  it("warns about clicks, which are left to the screen recorder", () => {
    const edit = resolveEditSpec(
      spec([{ ...clip, clicks: [{ t: 1, at: [0.5, 0.5] }] }]),
    )
    expect(edit.warnings).toEqual([
      "timeline[0] (clip): clicks are not rendered " +
        "(use the click highlight of the screen recorder)",
    ])
  })

  it("shortens a clip by its fast-forwarded parts", () => {
    const edit = resolveEditSpec(
      spec([{ ...clip, speed: [{ from: 2, to: 6, rate: 2 }] }]),
    )
    // 0.5-2s (1.5s) + 2-6s at x2 (2s) + 6-8s (2s) = 5.5s
    expect(edit.durationInFrames).toBe(165)
  })

  it("places shots by the recording's time, moves by the output's", () => {
    const edit = resolveEditSpec(
      spec([
        {
          ...clip,
          speed: [{ from: 2, to: 6, rate: 2 }],
          camera: [
            { t: 0.5, zoom: 2, center: [0.3, 0.3], move: "cut" },
            { t: 4, full: true },
            {
              t: 7,
              region: [0, 0, 0.5, 0.5],
              move: { duration: 1, easing: "linear" },
            },
          ],
        },
      ]),
    )
    const item = edit.items[0]
    if (item.type !== "clip") throw new Error("not a clip")
    expect(
      item.camera.map(({ frame, moveFrames, easing }) => ({
        frame,
        moveFrames,
        easing,
      })),
    ).toEqual([
      { frame: 0, moveFrames: 0, easing: "linear" },
      // 1.5s + (4 - 2) / 2 = 2.5s. Preset move: 0.45s easeOut.
      { frame: 75, moveFrames: 14, easing: "easeOut" },
      // 1.5s + 2s + 1s = 4.5s
      { frame: 135, moveFrames: 30, easing: "linear" },
    ])
  })

  it("pauses the recording during a move with pause", () => {
    const edit = resolveEditSpec(
      spec([
        {
          ...clip,
          camera: [
            {
              t: 2,
              full: true,
              move: { duration: 1, easing: "linear", pause: true },
            },
            { t: 3, full: true },
          ],
        },
      ]),
    )
    const item = edit.items[0]
    if (item.type !== "clip") throw new Error("not a clip")
    // 7.5s of recording + 1s of pause.
    expect(edit.durationInFrames).toBe(255)
    expect(item.pieces.map((p) => [p.srcStart, p.rate, p.outFrames])).toEqual([
      [15, 1, 45],
      [60, 0, 30],
      [60, 1, 180],
    ])
    // The move runs during the pause; later shots come after it.
    expect(item.camera.map((k) => k.frame)).toEqual([45, 105])
  })

  it("places captions by the recording's time", () => {
    const edit = resolveEditSpec(
      spec([
        {
          ...clip,
          speed: [{ from: 2, to: 6, rate: 2 }],
          holdEnd: 1,
          captions: [
            { from: 1, to: 4, text: "a" },
            { from: 7, to: 8, text: "b" },
          ],
        },
      ]),
    )
    const item = edit.items[0]
    if (item.type !== "clip") throw new Error("not a clip")
    expect(item.captions).toEqual([
      // 0.5s, and 1.5s + (4 - 2) / 2 = 2.5s
      { from: 15, to: 75, text: "a" },
      // 1.5s + 2s + 1s = 4.5s, to the end of the hold (5.5s + 1s)
      { from: 135, to: 195, text: "b" },
    ])
  })

  it("rejects speed segments outside the clip", () => {
    expect(() =>
      resolveEditSpec(
        spec([{ ...clip, speed: [{ from: 7, to: 9, rate: 2 }] }]),
      ),
    ).toThrow("timeline[0] (clip): speed 7–9 is outside the clip (0.5–8)")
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

describe("resolveEditSpec: locale", () => {
  const timeline: EditSpec["timeline"] = [
    {
      type: "titleCard",
      title: "Search",
      subtitle: "Search it.",
      translations: { ja: { title: "検索", subtitle: "検索する。" } },
    },
    {
      ...clip,
      captions: [
        { from: 1, to: 2, text: "Select", translations: { ja: "選択" } },
        { from: 3, to: 4, text: "Pick" },
      ],
    },
    { type: "endCard", tagline: "Go!" },
  ]

  it("shows English without a locale", () => {
    const edit = resolveEditSpec(spec(timeline))
    expect(edit.locale).toBe("en")
    expect(edit.items[0]).toMatchObject({ title: "Search" })
    expect(edit.warnings).toEqual([])
  })

  it("shows the translations and warns about missing ones", () => {
    const edit = resolveEditSpec(spec(timeline, { locale: "ja" }))
    expect(edit.items[0]).toMatchObject({
      title: "検索",
      subtitle: "検索する。",
    })
    const c = edit.items[1]
    expect(c.type === "clip" && c.captions.map((x) => x.text)).toEqual([
      "選択",
      "Pick",
    ])
    expect(edit.items[2]).toMatchObject({ tagline: "Go!" })
    expect(edit.warnings).toEqual([
      'timeline[1] (clip) captions[1]: no "ja" translation, English is shown',
      'timeline[2] (endCard): no "ja" translation, English is shown',
    ])
  })

  it("keeps the English subtitle when a translation has the title only", () => {
    const edit = resolveEditSpec(
      spec(
        [
          {
            type: "titleCard",
            title: "Search",
            subtitle: "Search it.",
            translations: { ja: { title: "検索" } },
          },
        ],
        { locale: "ja" },
      ),
    )
    expect(edit.items[0]).toMatchObject({
      title: "検索",
      subtitle: "Search it.",
    })
    expect(edit.warnings).toEqual([
      'timeline[0] (titleCard): no "ja" subtitle, English is shown',
    ])
  })
})

describe("itemStartFrames", () => {
  it("starts each item where the transition from the previous one starts", () => {
    const edit = resolveEditSpec(
      spec([
        { type: "titleCard", title: "Search" },
        { ...clip, holdEnd: 0.5 },
        { type: "endCard" },
      ]),
    )
    // Title: 72 frames; the clip's crossfade (12) overlaps its end. The
    // clip: 276 frames; the end card's fade-through (36) overlaps its end.
    expect(itemStartFrames(edit.items)).toEqual([0, 60, 60 + 276 - 36])
  })
})

describe("resolveEditSpec: captions", () => {
  it("shows the captions unless hidden", () => {
    expect(resolveEditSpec(spec([clip])).showCaptions).toBe(true)
    const hidden = resolveEditSpec(
      spec([{ ...clip, captions: [{ from: 1, to: 2, text: "Hi" }] }], {
        captions: "hide",
      }),
    )
    expect(hidden.showCaptions).toBe(false)
    // Still resolved, for the subtitles.
    expect(hidden.items[0]).toMatchObject({ captions: [{ text: "Hi" }] })
  })
})
