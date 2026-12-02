import type { EditSpec } from "../edit-spec/schema"
import {
  DEFAULT_LOCALE,
  TRANSLATED_LOCALES,
  type Locale,
} from "../i18n/locales"

/*
 * Which EditSpec videos are rendered from a spec (`yarn export`): with
 * captions in English and in each language the spec has translations for,
 * and the YouTube edition (src/youtube/youtube.ts) if it has `youtube`.
 */

/** Directory of the recordings in public/, as written in `clip.src`. */
export const RECORDINGS_DIR = "recordings"

/** `src` of every clip, without duplicates, in order. */
export function specRecordings(spec: EditSpec): string[] {
  const srcs = spec.timeline.flatMap((item) =>
    item.type === "clip" ? [item.src] : [],
  )
  return [...new Set(srcs)]
}

/**
 * English, then the languages that appear in any `translations` of the
 * spec. A language with only some texts translated is still included; the
 * render warns about the missing ones.
 */
export function specLocales(spec: EditSpec): Locale[] {
  const found = new Set<Locale>()
  for (const item of spec.timeline) {
    const all = [
      item.type === "titleCard" || item.type === "endCard"
        ? item.translations
        : undefined,
      ...(item.type === "clip"
        ? (item.captions ?? []).map((c) => c.translations)
        : []),
    ]
    for (const t of all) {
      for (const locale of Object.keys(t ?? {})) found.add(locale as Locale)
    }
  }
  return [DEFAULT_LOCALE, ...TRANSLATED_LOCALES.filter((l) => found.has(l))]
}

/** Where the poster is taken when the spec doesn't set `poster`. */
const DEFAULT_POSTER_POSITION = 0.7

/**
 * Frame of the poster image. `poster` is a time in the output video (s);
 * without it, 70% of the video: late enough to show the result of a demo,
 * before the end card. Clamped to the last frame.
 */
export function posterFrame(
  durationInFrames: number,
  fps: number,
  poster?: number,
): number {
  const frame =
    poster === undefined
      ? Math.floor(durationInFrames * DEFAULT_POSTER_POSITION)
      : Math.round(poster * fps)
  return Math.min(frame, durationInFrames - 1)
}

/** A video rendered from a spec. */
export type SpecVideo = {
  /** File name: "introduction-2026-ja", "introduction-2026-youtube". */
  id: string
  /** The spec as rendered: language, captions and output set. */
  spec: EditSpec
  /** The YouTube edition, with subtitles and the title / description. */
  youtube: boolean
}

/** Suffix of the YouTube edition's id. */
export const YOUTUBE_SUFFIX = "-youtube"

/**
 * Every video of a spec: one with captions per language (specLocales()),
 * then the YouTube edition.
 */
export function specVideos(name: string, spec: EditSpec): SpecVideo[] {
  const captioned = specLocales(spec).map((locale): SpecVideo => ({
    id: specPreviewId(name, locale),
    spec: { ...spec, locale },
    youtube: false,
  }))
  if (!spec.youtube) return captioned
  return [
    ...captioned,
    {
      id: `${name}${YOUTUBE_SUFFIX}`,
      spec: youtubeVideoSpec(spec),
      youtube: true,
    },
  ]
}

/**
 * The spec of the YouTube edition: in English, without captions (they
 * become subtitles), in `youtube.output` if given (with the spec's
 * background unless it sets its own).
 */
export function youtubeVideoSpec(spec: EditSpec): EditSpec {
  const youtubeOutput = spec.youtube?.output
  const background = youtubeOutput?.background ?? spec.output.background
  return {
    ...spec,
    locale: DEFAULT_LOCALE,
    captions: "hide",
    output: youtubeOutput
      ? { ...youtubeOutput, ...(background ? { background } : {}) }
      : spec.output,
  }
}

/** Id of a preview video: "introduction-2026", "introduction-2026-ja". */
export function specPreviewId(name: string, locale: Locale): string {
  return locale === DEFAULT_LOCALE ? name : `${name}-${locale}`
}

/**
 * Release asset name of a recording: the file name, for a `src` directly in
 * recordings/. Other paths can't be stored as assets (no directories).
 */
export function recordingAssetName(src: string): string | null {
  const m = src.match(new RegExp(`^${RECORDINGS_DIR}/([^/]+)$`))
  return m ? m[1] : null
}
