import { describe, expect, it } from "vitest"
import type { EditSpec } from "../../edit-spec/schema"
import {
  posterFrame,
  recordingAssetName,
  specLocales,
  specPreviewId,
  specRecordings,
  specVideos,
  youtubeVideoSpec,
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

describe("specVideos", () => {
  const translated = spec([
    {
      type: "endCard",
      tagline: "Go",
      translations: { ja: { tagline: "行こう" } },
    },
  ])

  it("has a video with captions per language", () => {
    expect(
      specVideos("a", translated).map((v) => [v.id, v.spec.locale, v.youtube]),
    ).toEqual([
      ["a", "en", false],
      ["a-ja", "ja", false],
    ])
  })

  it("adds the YouTube edition with ## YouTube", () => {
    const withYouTube = {
      ...translated,
      youtube: {
        title: "T",
        description: "",
        output: { width: 1920, height: 1080, fps: 30 },
      },
    }
    const videos = specVideos("a", withYouTube)
    expect(videos.map((v) => v.id)).toEqual(["a", "a-ja", "a-youtube"])
    expect(videos[2]).toEqual({
      id: "a-youtube",
      youtube: true,
      spec: youtubeVideoSpec(withYouTube),
    })
  })
})

describe("youtubeVideoSpec", () => {
  it("is English without captions, in the YouTube output if given", () => {
    const base = { ...spec([clip]), locale: "ja" as const }
    expect(
      youtubeVideoSpec({ ...base, youtube: { title: "T", description: "" } }),
    ).toMatchObject({ locale: "en", captions: "hide", output })
    expect(
      youtubeVideoSpec({
        ...base,
        youtube: {
          title: "T",
          description: "",
          output: { width: 1920, height: 1080, fps: 60 },
        },
      }).output,
    ).toEqual({ width: 1920, height: 1080, fps: 60 })
  })

  it("keeps the spec's background unless the YouTube output sets one", () => {
    const dark = { ...spec([clip]), output: { ...output, background: "#000" } }
    const youtube = (bg?: string) => ({
      title: "T",
      description: "",
      output: { width: 1920, height: 1080, fps: 30, background: bg },
    })
    expect(
      youtubeVideoSpec({ ...dark, youtube: youtube() }).output.background,
    ).toBe("#000")
    expect(
      youtubeVideoSpec({ ...dark, youtube: youtube("#fff") }).output.background,
    ).toBe("#fff")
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
