import { describe, expect, it } from "vitest"
import type { EditSpec } from "../../edit-spec/schema"
import {
  posterFrame,
  recordingAssetName,
  specLocales,
  specPreviewId,
  specRecordings,
  specVideoLocales,
} from "../specs"

const output = { width: 1440, height: 1080, fps: 30 }
const clip = { type: "clip", src: "recordings/a.mov", in: 0, out: 5 } as const

function spec(timeline: EditSpec["timeline"]): EditSpec {
  return { version: 1, output, timeline }
}

describe("specRecordings", () => {
  it("lists each recording once", () => {
    expect(
      specRecordings(
        spec([
          clip,
          { type: "titleCard", title: "T" },
          clip,
          { ...clip, src: "recordings/b.mov" },
        ]),
      ),
    ).toEqual(["recordings/a.mov", "recordings/b.mov"])
  })
})

describe("specLocales", () => {
  it("is English only without translations", () => {
    expect(specLocales(spec([clip]))).toEqual(["en"])
  })

  it("adds the languages found in any translation, in a fixed order", () => {
    expect(
      specLocales(
        spec([
          {
            ...clip,
            captions: [
              { from: 0, to: 1, text: "A", translations: { zh: "甲" } },
            ],
          },
          {
            type: "endCard",
            tagline: "Go",
            translations: { ja: { tagline: "行こう" } },
          },
        ]),
      ),
    ).toEqual(["en", "ja", "zh"])
  })
})

describe("specVideoLocales", () => {
  const translated = spec([
    {
      type: "endCard",
      tagline: "Go",
      translations: { ja: { tagline: "行こう" } },
    },
  ])

  it("is specLocales() without videoLocales", () => {
    expect(specVideoLocales(translated)).toEqual(["en", "ja"])
  })

  it("takes videoLocales when given", () => {
    expect(specVideoLocales({ ...translated, videoLocales: ["en"] })).toEqual([
      "en",
    ])
  })
})

describe("specPreviewId", () => {
  it("adds the language except for English", () => {
    expect(specPreviewId("intro", "en")).toBe("intro")
    expect(specPreviewId("intro", "ja")).toBe("intro-ja")
  })
})

describe("recordingAssetName", () => {
  it("takes the file name of a recording directly in recordings/", () => {
    expect(recordingAssetName("recordings/01-search.mov")).toBe("01-search.mov")
    expect(recordingAssetName("recordings/sub/a.mov")).toBeNull()
    expect(recordingAssetName("other/a.mov")).toBeNull()
  })
})

describe("posterFrame", () => {
  it("takes 70% of the video by default", () => {
    expect(posterFrame(300, 30)).toBe(210)
  })

  it("takes the given time in the output video", () => {
    expect(posterFrame(300, 30, 2.5)).toBe(75)
  })

  it("stays within the video", () => {
    expect(posterFrame(300, 30, 60)).toBe(299)
  })
})
