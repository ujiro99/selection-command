import {
  itemStartFrames,
  resolveEditSpec,
  type ResolvedEdit,
  type ResolvedItem,
} from "../edit-spec/resolve"
import type { EditSpec } from "../edit-spec/schema"
import {
  DEFAULT_LOCALE,
  TRANSLATED_LOCALES,
  type Locale,
  type TranslatedLocale,
} from "../i18n/locales"
import { specLocales, youtubeVideoSpec } from "../preview/specs"

/*
 * Files for uploading the YouTube edition of an EditSpec video (an English
 * video without captions, youtubeVideoSpec()): the title and description
 * (`youtube` of the spec) and subtitles (the captions), in each language.
 * See docs/edit-spec.md, 3.9.
 *
 * Times come from resolveEditSpec(), so they match the rendered video.
 */

/** Replaced with the chapter list in a description. */
export const CHAPTERS_PLACEHOLDER = "{{chapters}}"

/** YouTube ignores chapters unless there are 3 or more, each 10s or longer. */
const MIN_CHAPTERS = 3
const MIN_CHAPTER_SECONDS = 10

/**
 * YouTube's limit on the description, after the chapters are filled in. It
 * counts UTF-8 bytes, so a Japanese or Chinese character takes 3.
 */
const MAX_DESCRIPTION_BYTES = 5000

/** A subtitle, in seconds of the output video. */
export type Cue = { start: number; end: number; text: string }

/** A chapter of the description, in seconds of the output video. */
export type Chapter = { start: number; title: string }

export type YouTubeMetadata = {
  title: string
  description: string
  /** Missing translations and chapters YouTube would ignore. */
  warnings: string[]
}

/**
 * Languages to write files for: English, then the languages that have any
 * translation in the spec (texts of the video or of `youtube`).
 */
export function youtubeLocales(spec: EditSpec): Locale[] {
  const found = new Set<Locale>(specLocales(spec))
  for (const locale of Object.keys(spec.youtube?.translations ?? {})) {
    found.add(locale as Locale)
  }
  return [DEFAULT_LOCALE, ...TRANSLATED_LOCALES.filter((l) => found.has(l))]
}

/**
 * Frames during which a card's text is fully shown: from the end of its
 * transition in to the start of the transition to the next item.
 */
function shownFrames(
  items: ResolvedItem[],
  starts: number[],
  i: number,
): [number, number] {
  const start = starts[i] + items[i].enter.frames
  const next = items[i + 1]
  const end = starts[i] + items[i].frames - (next ? next.enter.frames : 0)
  return [start, end]
}

function cardText(item: ResolvedItem): string | null {
  switch (item.type) {
    case "titleCard": {
      const title = `${item.index != null ? `${item.index}. ` : ""}${item.title}`
      return item.subtitle ? `${title}\n${item.subtitle}` : title
    }
    case "endCard":
      return item.tagline ?? null
    case "clip":
      return null
  }
}

/** The spec resolved in `locale`. */
function resolveIn(spec: EditSpec, locale: Locale): ResolvedEdit {
  return resolveEditSpec({ ...spec, locale })
}

/**
 * Subtitles in `locale` for the video rendered in `videoLocale`.
 *
 * The captions are always included, shown on the video or not. The texts of
 * the title cards and the end card are included too unless the subtitles
 * are in the video's language, where they are on the screen already.
 */
export function subtitleCues(
  spec: EditSpec,
  locale: Locale,
  videoLocale: Locale = DEFAULT_LOCALE,
): { cues: Cue[]; warnings: string[] } {
  const edit = resolveIn(spec, locale)
  const starts = itemStartFrames(edit.items)
  const seconds = (frame: number) => frame / edit.fps
  const cues: Cue[] = []
  edit.items.forEach((item, i) => {
    if (item.type === "clip") {
      for (const c of item.captions) {
        // A caption squeezed to nothing by a fast speed segment is never
        // shown; an empty cue would only confuse subtitle parsers.
        if (c.to <= c.from) continue
        cues.push({
          start: seconds(starts[i] + c.from),
          end: seconds(starts[i] + c.to),
          text: c.text,
        })
      }
      return
    }
    if (locale === videoLocale) return
    const text = cardText(item)
    if (!text) return
    const [start, end] = shownFrames(edit.items, starts, i)
    if (end > start) {
      cues.push({ start: seconds(start), end: seconds(end), text })
    }
  })
  cues.sort((a, b) => a.start - b.start)
  // Only the missing translations matter here, not how the video is drawn.
  const warnings = edit.warnings.filter((w) => w.includes(`"${locale}"`))
  return { cues, warnings }
}

/** Chapters from the title cards, in `locale`. The first one is at 0:00. */
export function chapters(spec: EditSpec, locale: Locale): Chapter[] {
  const edit = resolveIn(spec, locale)
  const starts = itemStartFrames(edit.items)
  const list: Chapter[] = []
  edit.items.forEach((item, i) => {
    if (item.type !== "titleCard") return
    const [start] = shownFrames(edit.items, starts, i)
    list.push({
      // YouTube needs the first chapter at 0:00.
      start: list.length === 0 ? 0 : Math.floor(start / edit.fps),
      title: item.title,
    })
  })
  return list
}

/** `m:ss`, or `h:mm:ss` from an hour, as YouTube writes chapter times. */
export function formatChapterTime(seconds: number): string {
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`
}

/** Problems that make YouTube ignore the chapters. */
function chapterWarnings(list: Chapter[], videoSeconds: number): string[] {
  const warnings: string[] = []
  if (list.length < MIN_CHAPTERS) {
    warnings.push(
      `chapters: YouTube needs ${MIN_CHAPTERS} or more chapters (title cards), found ${list.length}`,
    )
  }
  list.forEach((c, i) => {
    const end = list[i + 1]?.start ?? videoSeconds
    if (end - c.start < MIN_CHAPTER_SECONDS) {
      warnings.push(
        `chapters: "${c.title}" is shorter than ${MIN_CHAPTER_SECONDS}s (${end - c.start}s); YouTube ignores the chapters`,
      )
    }
  })
  return warnings
}

/**
 * Title and description in `locale`, falling back to English (with a
 * warning) when it has no translation. `{{chapters}}` in the description
 * becomes the chapter list. Throws if the spec has no `youtube`, or if the
 * description gets longer than YouTube accepts.
 */
export function youtubeMetadata(
  spec: EditSpec,
  locale: Locale,
): YouTubeMetadata {
  const youtube = spec.youtube
  if (!youtube) throw new Error("the spec has no ## YouTube section")
  const warnings: string[] = []
  let text = { title: youtube.title, description: youtube.description }
  if (locale !== DEFAULT_LOCALE) {
    const translated = youtube.translations?.[locale as TranslatedLocale]
    if (translated) {
      text = translated
    } else {
      warnings.push(
        `youtube: no "${locale}" title and description, English is used`,
      )
    }
  }

  let description = text.description
  if (description.includes(CHAPTERS_PLACEHOLDER)) {
    const edit = resolveIn(spec, locale)
    const list = chapters(spec, locale)
    warnings.push(
      ...chapterWarnings(list, Math.floor(edit.durationInFrames / edit.fps)),
      // Missing translations of the chapter titles only, not how the
      // cards are drawn.
      ...edit.warnings.filter(
        (w) => w.includes("(titleCard)") && w.includes(`"${locale}"`),
      ),
    )
    const lines = list
      .map((c) => `${formatChapterTime(c.start)} ${c.title}`)
      .join("\n")
    description = description.split(CHAPTERS_PLACEHOLDER).join(lines)
  }
  // The schema checks the description as written; the chapter titles are
  // added after it.
  if (/[<>]/.test(description)) {
    throw new Error(
      `youtube: the "${locale}" description has < or > (from the chapter titles?); YouTube does not accept them`,
    )
  }
  const bytes = new TextEncoder().encode(description).length
  if (bytes > MAX_DESCRIPTION_BYTES) {
    throw new Error(
      `youtube: the "${locale}" description is ${bytes} bytes; YouTube accepts ${MAX_DESCRIPTION_BYTES} bytes (UTF-8)`,
    )
  }
  return { title: text.title, description, warnings }
}

/** `00:01:02,345` (SRT) or `00:01:02.345` (WebVTT). */
function formatCueTime(seconds: number, separator: "," | "."): string {
  const ms = Math.round(seconds * 1000)
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  const pad = (n: number, w = 2) => String(n).padStart(w, "0")
  return `${pad(h)}:${pad(m)}:${pad(s)}${separator}${pad(ms % 1000, 3)}`
}

/** SubRip (.srt), the format to upload to YouTube. */
export function formatSrt(cues: Cue[]): string {
  return cues
    .map(
      (c, i) =>
        `${i + 1}\n${formatCueTime(c.start, ",")} --> ${formatCueTime(c.end, ",")}\n${c.text}\n`,
    )
    .join("\n")
}

/** `&`, `<` and `>` start escapes and tags in a WebVTT cue: escape them. */
function escapeVtt(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/** WebVTT (.vtt), for <track> in the preview gallery. */
export function formatVtt(cues: Cue[]): string {
  const body = cues
    .map(
      (c) =>
        `${formatCueTime(c.start, ".")} --> ${formatCueTime(c.end, ".")}\n${escapeVtt(c.text)}\n`,
    )
    .join("\n")
  return `WEBVTT\n\n${body}`
}

/** Everything written for one language of the YouTube edition. */
export type YouTubeLocaleFiles = {
  locale: Locale
  /** Undefined when the spec has no `youtube`. */
  metadata?: YouTubeMetadata
  cues: Cue[]
  warnings: string[]
}

/**
 * Title, description and subtitles of the YouTube edition, in every
 * language of the spec (youtubeLocales()).
 */
export function youtubeFiles(spec: EditSpec): YouTubeLocaleFiles[] {
  const video = youtubeVideoSpec(spec)
  return youtubeLocales(spec).map((locale) => {
    const metadata = spec.youtube ? youtubeMetadata(video, locale) : undefined
    const subtitles = subtitleCues(video, locale, video.locale)
    return {
      locale,
      metadata,
      cues: subtitles.cues,
      // Both resolve the spec in `locale`: report each warning once.
      warnings: [
        ...new Set([...(metadata?.warnings ?? []), ...subtitles.warnings]),
      ],
    }
  })
}
