import { describe, expect, it } from "vitest"
import {
  groupByBranch,
  renderGalleryHtml,
  selectStale,
  type PreviewEntry,
} from "../gallery"
import { branchSlug, type PreviewManifest } from "../manifest"

function entry(
  branch: string,
  renderedAt: string,
  commit = "abc1234def",
): PreviewEntry {
  const manifest: PreviewManifest = {
    branch,
    commit,
    message: "msg",
    renderedAt,
    repository: "owner/repo",
    runUrl: "",
    videos: [
      {
        id: "GoogleSearch",
        file: "GoogleSearch.mp4",
        poster: "GoogleSearch.jpg",
        width: 1920,
        height: 1080,
        fps: 30,
        durationInSeconds: 12.7,
        sizeInBytes: 5_000_000,
      },
    ],
  }
  return { dir: `${branchSlug(branch)}/${commit.slice(0, 7)}`, manifest }
}

describe("branchSlug", () => {
  it("replaces characters that are unsafe in paths", () => {
    expect(branchSlug("feat/remotion-video")).toBe("feat-remotion-video")
    expect(branchSlug("a b#c")).toBe("a-b-c")
  })
})

describe("groupByBranch", () => {
  it("sorts renders and branches newest first", () => {
    const groups = groupByBranch([
      entry("a", "2026-01-01T00:00:00Z", "a1"),
      entry("b", "2026-01-03T00:00:00Z", "b1"),
      entry("a", "2026-01-02T00:00:00Z", "a2"),
    ])
    expect(groups.map((g) => g.branch)).toEqual(["b", "a"])
    expect(groups[1].entries.map((e) => e.manifest.commit)).toEqual([
      "a2",
      "a1",
    ])
  })
})

describe("selectStale", () => {
  const entries = [
    entry("a", "2026-01-01T00:00:00Z", "a1"),
    entry("a", "2026-01-02T00:00:00Z", "a2"),
    entry("a", "2026-01-03T00:00:00Z", "a3"),
    entry("gone", "2026-01-03T00:00:00Z", "g1"),
  ]

  it("keeps the newest renders per branch", () => {
    const stale = selectStale(entries, 2)
    expect(stale.map((e) => e.manifest.commit)).toEqual(["a1"])
  })

  it("drops branches that no longer exist", () => {
    const stale = selectStale(entries, 2, { liveBranches: new Set(["a"]) })
    expect(stale.map((e) => e.manifest.commit).sort()).toEqual(["a1", "g1"])
  })

  it("keeps only the branches rendered most recently", () => {
    const many = [
      entry("old", "2026-01-01T00:00:00Z", "o1"),
      entry("mid", "2026-01-02T00:00:00Z", "m1"),
      entry("new", "2026-01-04T00:00:00Z", "n1"),
      // An old branch with a new render counts as recent.
      entry("revived", "2026-01-01T12:00:00Z", "r1"),
      entry("revived", "2026-01-03T00:00:00Z", "r2"),
    ]
    const stale = selectStale(many, 3, { maxBranches: 2 })
    expect(stale.map((e) => e.manifest.commit).sort()).toEqual(["m1", "o1"])
  })

  it("counts only live branches toward maxBranches", () => {
    const many = [
      entry("a", "2026-01-01T00:00:00Z", "a1"),
      entry("b", "2026-01-02T00:00:00Z", "b1"),
      entry("gone", "2026-01-03T00:00:00Z", "g1"),
    ]
    const stale = selectStale(many, 3, {
      liveBranches: new Set(["a", "b"]),
      maxBranches: 2,
    })
    expect(stale.map((e) => e.manifest.commit)).toEqual(["g1"])
  })
})

describe("renderGalleryHtml", () => {
  it("links videos relative to the gallery and escapes text", () => {
    const e = entry("feat/<x>", "2026-01-01T00:00:00Z")
    const html = renderGalleryHtml([e])
    expect(html).toContain(`src="${e.dir}/GoogleSearch.mp4"`)
    expect(html).toContain("feat/&lt;x&gt;")
    expect(html).not.toContain("feat/<x>")
  })

  it("adds subtitle tracks and the YouTube texts", () => {
    const e = entry("main", "2026-01-01T00:00:00Z")
    e.manifest.videos[0] = {
      ...e.manifest.videos[0],
      subtitles: [{ locale: "ja", vtt: "v.ja.vtt", srt: "v.ja.srt" }],
      youtube: [{ locale: "en", title: "Title & more", description: "Line" }],
    }
    const html = renderGalleryHtml([e])
    expect(html).toContain(
      `<track kind="subtitles" srclang="ja" label="ja" src="${e.dir}/v.ja.vtt">`,
    )
    expect(html).toContain(`href="${e.dir}/v.ja.srt" download>ja.srt</a>`)
    expect(html).toContain("Title &amp; more")
  })

  it("shows a placeholder without previews", () => {
    expect(renderGalleryHtml([])).toContain("No previews yet.")
  })
})
