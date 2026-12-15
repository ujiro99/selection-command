import { describe, expect, it } from "vitest"
import type { EditSpec } from "../../edit-spec/schema"
import {
  chapters,
  formatChapterTime,
  formatSrt,
  formatVtt,
  subtitleCues,
  youtubeFiles,
  youtubeLocales,
  youtubeMetadata,
} from "../youtube"

const output = { width: 1920, height: 1080, fps: 30 }

/** A chapter: title card + 12s clip with a caption. */
function chapter(n: number, title: string, ja: string): EditSpec["timeline"] {
  return [
    {
      type: "titleCard",
      index: n,
      title,
      subtitle: "Sub",
      translations: { ja: { title: ja, subtitle: "副" } },
    },
    {
      type: "clip",
      src: "recordings/a.mov",
      in: 0,
      out: 12,
      captions: [
        {
          from: 1,
          to: 3,
          text: `Caption ${n}`,
          translations: { ja: `字幕${n}` },
        },
      ],
    },
  ]
}

const spec: EditSpec = {
  version: 1,
  output,
  captions: "hide",
  timeline: [
    ...chapter(1, "Search", "検索"),
    ...chapter(2, "Ask AI", "AIに質問"),
    ...chapter(3, "Preview", "プレビュー"),
    {
      type: "endCard",
      tagline: "Go",
      translations: { ja: { tagline: "行こう" } },
    },
  ],
  youtube: {
    title: "Title",
    description: "Intro\n{{chapters}}\nEnd",
    translations: { ja: { title: "タイトル", description: "{{chapters}}" } },
  },
}

describe("youtubeLocales", () => {
  it("adds the languages of the video texts and of youtube", () => {
    expect(youtubeLocales(spec)).toEqual(["en", "ja"])
    expect(
      youtubeLocales({
        ...spec,
        timeline: [{ type: "endCard" }],
        youtube: {
          title: "T",
          description: "",
          translations: { zh: { title: "标题", description: "" } },
        },
      }),
    ).toEqual(["en", "zh"])
  })
})

describe("subtitleCues", () => {
  // lp-intro: the first card is shown 0.2s + 1.8s, then crossfades into the
  // clip in 0.4s. The clip starts at 2.0s.
  it("has the captions only in the video's language", () => {
    const { cues } = subtitleCues(spec, "en")
    expect(cues.map((c) => c.text)).toEqual([
      "Caption 1",
      "Caption 2",
      "Caption 3",
    ])
    expect(cues[0]).toEqual({ start: 3, end: 5, text: "Caption 1" })
  })

  it("adds the card texts in other languages", () => {
    const { cues } = subtitleCues(spec, "ja")
    expect(cues.map((c) => c.text)).toEqual([
      "1. 検索\n副",
      "字幕1",
      "2. AIに質問\n副",
      "字幕2",
      "3. プレビュー\n副",
      "字幕3",
      "行こう",
    ])
    // The first card: from the start to the crossfade into the clip.
    expect(cues[0]).toMatchObject({ start: 0, end: 2 })
  })

  it("leaves out the cards in the language the video is rendered in", () => {
    const { cues } = subtitleCues(spec, "ja", "ja")
    expect(cues.map((c) => c.text)).toEqual(["字幕1", "字幕2", "字幕3"])
  })
})

describe("chapters", () => {
  it("starts at each title card, the first at 0:00", () => {
    const list = chapters(spec, "ja")
    expect(list.map((c) => c.title)).toEqual(["検索", "AIに質問", "プレビュー"])
    expect(list[0].start).toBe(0)
    // Card 2 is fully shown when the clip (2s..14s) has faded out.
    expect(list[1].start).toBe(14)
  })
})

describe("youtubeMetadata", () => {
  it("fills in the chapters", () => {
    const m = youtubeMetadata(spec, "en")
    expect(m.title).toBe("Title")
    expect(m.description).toBe(
      "Intro\n0:00 Search\n0:14 Ask AI\n0:27 Preview\nEnd",
    )
    expect(m.warnings).toEqual([])
  })

  it("uses the translation, or English with a warning", () => {
    expect(youtubeMetadata(spec, "ja").title).toBe("タイトル")
    const zh = youtubeMetadata(spec, "zh")
    expect(zh.title).toBe("Title")
    expect(zh.warnings[0]).toContain('no "zh" title and description')
  })

  it("warns when YouTube would ignore the chapters", () => {
    const short = { ...spec, timeline: chapter(1, "Search", "検索") }
    expect(youtubeMetadata(short, "en").warnings).toEqual([
      "chapters: YouTube needs 3 or more chapters (title cards), found 1",
    ])
  })

  it("counts the description in UTF-8 bytes", () => {
    // 1700 characters, 5100 bytes.
    const ja = {
      ...spec,
      youtube: { title: "T", description: "あ".repeat(1700) },
    }
    expect(() => youtubeMetadata(ja, "en")).toThrow("5100 bytes")
  })

  it("fails on < or > from the chapter titles", () => {
    const tagged = {
      ...spec,
      timeline: [...chapter(1, "Use <Tab>", "タブ"), ...spec.timeline.slice(2)],
    }
    expect(() => youtubeMetadata(tagged, "en")).toThrow("< or >")
  })

  it("fails when the description gets too long", () => {
    const long = {
      ...spec,
      youtube: { title: "T", description: "x".repeat(4990) + "{{chapters}}" },
    }
    expect(() => youtubeMetadata(long, "en")).toThrow("YouTube accepts 5000")
  })
})

describe("youtubeFiles", () => {
  it("has the texts and subtitles of each language", () => {
    const files = youtubeFiles(spec)
    expect(
      files.map((f) => [f.locale, f.metadata?.title, f.cues.length]),
    ).toEqual([
      ["en", "Title", 3],
      ["ja", "タイトル", 7],
    ])
  })
})

describe("formats", () => {
  const cues = [
    { start: 1.5, end: 3, text: "A" },
    { start: 3661.25, end: 3662, text: "B\nC" },
  ]

  it("writes SubRip", () => {
    expect(formatSrt(cues)).toBe(
      "1\n00:00:01,500 --> 00:00:03,000\nA\n\n" +
        "2\n01:01:01,250 --> 01:01:02,000\nB\nC\n",
    )
  })

  it("writes WebVTT", () => {
    expect(formatVtt(cues)).toBe(
      "WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nA\n\n" +
        "01:01:01.250 --> 01:01:02.000\nB\nC\n",
    )
  })

  it("escapes &, < and > in WebVTT only", () => {
    const tag = [{ start: 0, end: 1, text: "Press <Enter> & go" }]
    expect(formatVtt(tag)).toContain("Press &lt;Enter&gt; &amp; go")
    expect(formatSrt(tag)).toContain("Press <Enter> & go")
  })

  it("writes chapter times as YouTube does", () => {
    expect(formatChapterTime(0)).toBe("0:00")
    expect(formatChapterTime(75.9)).toBe("1:15")
    expect(formatChapterTime(3725)).toBe("1:02:05")
  })
})
