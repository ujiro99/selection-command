import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
  parseTime,
} from "../markdown"

const header = `---
preset: lp-intro
output: 1440x1080@30
---
`

function errorsOf(markdown: string) {
  try {
    parseEditSpecMarkdown(markdown)
  } catch (e) {
    if (e instanceof EditSpecMarkdownError) return e.errors
    throw e
  }
  throw new Error("no error")
}

describe("parseTime", () => {
  it("reads m:ss.s and seconds", () => {
    expect(parseTime("0:02.5")).toBe(2.5)
    expect(parseTime("1:05")).toBe(65)
    expect(parseTime("12.5")).toBe(12.5)
  })

  it("rejects other forms", () => {
    expect(() => parseTime("2s")).toThrow('invalid time "2s"')
  })
})

describe("parseEditSpecMarkdown", () => {
  it("converts the example of docs/edit-spec.md, 5.1", () => {
    const spec = parseEditSpecMarkdown(`${header}
# 動画のタイトル

## 1. Search

Search the selected text using
Google or other search engines.

- clip: recordings/search.mov 0:02.0–0:10.5
- speed: 0:06.0–0:08.0 x2
- hold: 1.0

| t      | カメラ                | 動き         | メモ             |
| ------ | --------------------- | ------------ | ---------------- |
| 0:02.0 | zoom 2.0 @ 0.25, 0.18 | cut          | テキストを選択   |
| 0:04.6 | zoom 2.2 @ 0.28, 0.14 | 0.3s easeOut | メニュー表示     |
| 0:05.6 | region 0, 0, 1, 0.75  |              | ポップアップ表示 |

- click: 0:02.5 @ 0.30, 0.20

## scene: google-search-demo

## End

Launch any action in a flash!⚡
`)
    expect(spec).toEqual({
      version: 1,
      preset: "lp-intro",
      output: { width: 1440, height: 1080, fps: 30 },
      timeline: [
        {
          type: "titleCard",
          index: 1,
          title: "Search",
          subtitle:
            "Search the selected text using\nGoogle or other search engines.",
        },
        {
          type: "clip",
          src: "recordings/search.mov",
          in: 2,
          out: 10.5,
          speed: [{ from: 6, to: 8, rate: 2 }],
          holdEnd: 1,
          camera: [
            { t: 2, zoom: 2, center: [0.25, 0.18], move: "cut" },
            {
              t: 4.6,
              zoom: 2.2,
              center: [0.28, 0.14],
              move: { duration: 0.3, easing: "easeOut" },
            },
            { t: 5.6, region: [0, 0, 1, 0.75] },
          ],
          clicks: [{ t: 2.5, at: [0.3, 0.2] }],
        },
        { type: "scene", id: "google-search-demo" },
        { type: "endCard", tagline: "Launch any action in a flash!⚡" },
      ],
    })
  })

  it("converts docs/examples/introduction-2026.md", () => {
    const markdown = readFileSync(
      new URL("../../../docs/examples/introduction-2026.md", import.meta.url),
      "utf8",
    )
    const spec = parseEditSpecMarkdown(markdown)
    expect(spec.timeline.map((item) => item.type)).toEqual([
      "titleCard",
      "clip",
      "titleCard",
      "clip",
      "titleCard",
      "clip",
      "titleCard",
      "clip",
      "endCard",
    ])
  })

  it("ignores notes: other paragraphs, tables and list items", () => {
    const spec = parseEditSpecMarkdown(`${header}
## 1. A

Subtitle.

- clip: a.mov 0–2

A note about \`- speed: 1–2 x2\`.

| 項目 | 値 |
| ---- | -- |
| x    | y  |

- todo: re-record
`)
    expect(spec.timeline).toEqual([
      { type: "titleCard", index: 1, title: "A", subtitle: "Subtitle." },
      { type: "clip", src: "a.mov", in: 0, out: 2 },
    ])
  })

  it("reads output format names", () => {
    const parse = (output: string) =>
      parseEditSpecMarkdown(`---
output: ${output}
background: #000
---

## End
`).output
    expect(parse("youtube")).toEqual({
      width: 1920,
      height: 1080,
      fps: 30,
      background: "#000",
    })
    expect(parse("lp")).toMatchObject({ width: 1440, height: 1080, fps: 30 })
    expect(parse("1280x720@60")).toMatchObject({
      width: 1280,
      height: 720,
      fps: 60,
    })
    expect(errorsOf(`---\noutput: tv\n---\n`)).toContainEqual({
      line: 2,
      message: 'output must be "youtube" or "lp" or like 1920x1080@30',
    })
  })

  it("reads captions", () => {
    const spec = parseEditSpecMarkdown(`${header}
## Clip

- clip: a.mov 0–5
- caption: 0:01.0–0:02.5 Select any text
- caption: 3–5 "Results open right here — no tab switching"
`)
    const clip = spec.timeline.find((item) => item.type === "clip")
    expect(clip?.captions).toEqual([
      { from: 1, to: 2.5, text: "Select any text" },
      { from: 3, to: 5, text: "Results open right here — no tab switching" },
    ])
    expect(
      errorsOf(`${header}\n## A\n\n- clip: a.mov 0–5\n- caption: 1 text\n`),
    ).toEqual([{ line: 9, message: 'caption must be "<from>–<to> <text>"' }])
  })

  it("reads pause in the move column", () => {
    const spec = parseEditSpecMarkdown(`${header}
## Clip

- clip: a.mov 0–5

| t   | カメラ | 動き                 |
| --- | ------ | -------------------- |
| 1   | full   | 0.6s easeInOut pause |
| 2   | full   | 0.5s pause           |
`)
    const clip = spec.timeline.find((item) => item.type === "clip")
    expect(clip?.camera?.map((shot) => shot.move)).toEqual([
      { duration: 0.6, easing: "easeInOut", pause: true },
      { duration: 0.5, pause: true },
    ])
  })

  it("applies enter to the heading's item before a clip, to the clip after", () => {
    const spec = parseEditSpecMarkdown(`${header}
## 1. A

- enter: cut
- clip: a.mov 0–2
- enter: fadeThrough 0.4 0.2 #000000
`)
    expect(spec.timeline[0]).toMatchObject({ enter: { type: "cut" } })
    expect(spec.timeline[1]).toMatchObject({
      enter: { type: "fadeThrough", out: 0.4, in: 0.2, color: "#000000" },
    })
  })

  it("reports format errors with line numbers", () => {
    expect(
      errorsOf(`${header}
## 1. A

- speed: 1–2 x2
- clip: a.mov 0–2
- hold: long

| t   | camera     |
| --- | ---------- |
| 1.0 | zoom 2     |
`),
    ).toEqual([
      { line: 8, message: "needs a `- clip:` line before it in this section" },
      { line: 10, message: "hold must be seconds" },
      {
        line: 14,
        message:
          'camera must be "zoom <n> @ <x>, <y>", "region <x>, <y>, <w>, <h>" or "full"',
      },
    ])
  })

  it("reports schema errors at the item's line", () => {
    expect(
      errorsOf(`${header}
## 1. A

- clip: a.mov 0:05–0:02
`),
    ).toEqual([{ line: 8, message: "in must be before out" }])
  })

  it("requires the output", () => {
    expect(errorsOf("## 1. A\n")).toEqual([
      {
        line: 1,
        message: "output is missing (front matter: output: youtube)",
      },
    ])
  })
})
