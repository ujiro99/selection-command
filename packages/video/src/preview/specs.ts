import type { EditSpec } from "../edit-spec/schema"
import {
  DEFAULT_LOCALE,
  TRANSLATED_LOCALES,
  type Locale,
} from "../i18n/locales"

/*
 * Which EditSpec videos the preview renders: every specs/*.md, in English
 * and in each language the spec has translations for.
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

/**
 * Languages the preview renders the video in: `videoLocales` of the spec,
 * or specLocales().
 */
export function specVideoLocales(spec: EditSpec): Locale[] {
  return spec.videoLocales ? [...new Set(spec.videoLocales)] : specLocales(spec)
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
