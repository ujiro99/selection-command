import { DEFAULT_LOCALE, type Locale } from "../i18n/locales"
import { sec } from "../lib/timeline"
import type { CameraKey } from "./camera"
import { PRESETS } from "./presets"
import type { EditSpec, Preset, TimelineItem, Transition } from "./schema"
import {
  outputFrameAt,
  piecesFrames,
  speedPieces,
  type SpeedPiece,
} from "./speed"

/*
 * Turns an EditSpec into frame-based items for the Edit composition.
 * Pure function, so the timing rules of docs/edit-spec.md can be tested
 * without rendering.
 */

export type ResolvedTransition =
  | { type: "cut"; frames: 0 }
  | { type: "crossfade"; frames: number }
  | {
      type: "fadeThrough"
      frames: number
      color: string
      outFrames: number
      inFrames: number
    }

type ItemBase = {
  /** Length of the item's sequence, including overlapping transitions. */
  frames: number
  /** Transition from the previous item. Always "cut" for the first item. */
  enter: ResolvedTransition
}

export type ResolvedTitleCard = ItemBase & {
  type: "titleCard"
  index?: number
  title: string
  subtitle?: string
}

export type ResolvedClip = ItemBase & {
  type: "clip"
  src: string
  /** Parts of the recording played at one rate, in order. */
  pieces: SpeedPiece[]
  /** Frames played from the recording (sum of the pieces). */
  playFrames: number
  /** Frame of the recording held after playing (the one at `out`). */
  holdSrcFrame: number
  /**
   * Frames the last frame is held: `holdEnd` plus the transition to the
   * next item, so that the whole `holdEnd` stays visible.
   */
  holdFrames: number
  camera: CameraKey[]
  captions: ResolvedCaption[]
}

/** A caption on the clip's output frames, from the clip's start. */
export type ResolvedCaption = { from: number; to: number; text: string }

export type ResolvedEndCard = ItemBase & {
  type: "endCard"
  tagline?: string
}

export type ResolvedItem = ResolvedTitleCard | ResolvedClip | ResolvedEndCard

export type ResolvedEdit = {
  /** Language of the texts in `items`. */
  locale: Locale
  width: number
  height: number
  fps: number
  background: string
  durationInFrames: number
  /** Fade-in of the first item from the background. */
  fadeInFrames: number
  /** Draw the captions (`captions: "show"`). */
  showCaptions: boolean
  items: ResolvedItem[]
  /** Parts of the spec that are valid but not rendered as written. */
  warnings: string[]
}

const DEFAULT_PRESET = "lp-intro"
const DEFAULT_BACKGROUND = "#ffffff"

/** Preset values with the spec's `defaults` applied on top. */
export function resolvePreset(spec: EditSpec): Preset {
  const base = PRESETS[spec.preset ?? DEFAULT_PRESET]
  const d = spec.defaults ?? {}
  return {
    titleCard: { ...base.titleCard, ...d.titleCard },
    clip: { ...base.clip, ...d.clip },
    endCard: { ...base.endCard, ...d.endCard },
    camera: { ...base.camera, ...d.camera },
    click: { ...base.click, ...d.click },
  }
}

function resolveTransition(t: Transition, fps: number): ResolvedTransition {
  switch (t.type) {
    case "cut":
      return { type: "cut", frames: 0 }
    case "crossfade": {
      const frames = sec(t.duration, fps)
      return frames > 0 ? { type: "crossfade", frames } : cutTransition()
    }
    case "fadeThrough": {
      const outFrames = sec(t.out, fps)
      const inFrames = sec(t.in, fps)
      const frames = outFrames + inFrames
      if (frames === 0) return cutTransition()
      return {
        type: "fadeThrough",
        frames,
        color: t.color ?? DEFAULT_BACKGROUND,
        outFrames,
        inFrames,
      }
    }
  }
}

function cutTransition(): ResolvedTransition {
  return { type: "cut", frames: 0 }
}

/** Frames of the first item's fade-in from the background. */
function fadeInFrames(t: ResolvedTransition): number {
  return t.type === "fadeThrough" ? t.inFrames : t.frames
}

function itemLabel(item: TimelineItem, i: number): string {
  return `timeline[${i}] (${item.type})`
}

/**
 * The translation of `locale`, or `english` (with a warning) when it is
 * missing. English is the text outside `translations`.
 */
function localize<T>(
  english: T,
  translations: Partial<Record<Locale, T>> | undefined,
  locale: Locale,
  label: string,
  warnings: string[],
): T {
  if (locale === DEFAULT_LOCALE) return english
  const text = translations?.[locale]
  if (text !== undefined) return text
  warnings.push(`${label}: no "${locale}" translation, English is shown`)
  return english
}

export function resolveEditSpec(spec: EditSpec): ResolvedEdit {
  const { fps, width, height } = spec.output
  const preset = resolvePreset(spec)
  const locale = spec.locale ?? DEFAULT_LOCALE
  const warnings: string[] = []

  for (const [i, item] of spec.timeline.entries()) {
    if (item.type === "scene") {
      throw new Error(`${itemLabel(item, i)}: scene is not supported yet`)
    }
  }
  const timeline = spec.timeline as Exclude<TimelineItem, { type: "scene" }>[]

  // `enter` of every item, preset values filled in.
  const enters = timeline.map((item) =>
    resolveTransition(item.enter ?? preset[item.type].enter, fps),
  )
  const fadeIn = fadeInFrames(enters[0])
  const enterFrames = (i: number) => (i === 0 ? 0 : enters[i].frames)
  const exitFrames = (i: number) =>
    i + 1 < timeline.length ? enters[i + 1].frames : 0

  const items: ResolvedItem[] = timeline.map((item, i) => {
    const enter = i === 0 ? cutTransition() : enters[i]
    // Cards: `duration` is the still time, so transitions are added on top.
    const cardFrames = (duration: number) =>
      sec(duration, fps) +
      enterFrames(i) +
      exitFrames(i) +
      (i === 0 ? fadeIn : 0)

    switch (item.type) {
      case "titleCard": {
        const text = localize(
          { title: item.title, subtitle: item.subtitle },
          item.translations,
          locale,
          itemLabel(item, i),
          warnings,
        )
        // A translation may give the title only: keep the English subtitle
        // then, like any other missing translation. (Without a translation,
        // `text` is the English one and has the subtitle.)
        let subtitle = text.subtitle
        if (subtitle === undefined && item.subtitle !== undefined) {
          warnings.push(
            `${itemLabel(item, i)}: no "${locale}" subtitle, English is shown`,
          )
          subtitle = item.subtitle
        }
        return {
          type: "titleCard",
          frames: cardFrames(item.duration ?? preset.titleCard.duration),
          enter,
          index: item.index,
          title: text.title,
          subtitle,
        }
      }
      case "endCard": {
        const tagline =
          item.tagline === undefined
            ? undefined
            : localize(
                { tagline: item.tagline },
                item.translations,
                locale,
                itemLabel(item, i),
                warnings,
              ).tagline
        return {
          type: "endCard",
          frames: cardFrames(item.duration ?? preset.endCard.duration),
          enter,
          tagline,
        }
      }
      case "clip": {
        // Clips: the output length is the recording's length, and
        // transitions overlap it, except a hold (see docs/edit-spec.md, 3.7).
        // Shots with `move.pause` hold the recording during the move.
        const pauses = (item.camera ?? []).flatMap((shot) =>
          typeof shot.move === "object" && shot.move.pause
            ? [{ at: shot.t, duration: shot.move.duration }]
            : [],
        )
        let pieces: SpeedPiece[]
        try {
          pieces = speedPieces(item.in, item.out, item.speed ?? [], fps, pauses)
        } catch (e) {
          throw new Error(`${itemLabel(item, i)}: ${(e as Error).message}`, {
            cause: e,
          })
        }
        const playFrames = piecesFrames(pieces)
        if (playFrames <= 0) {
          throw new Error(`${itemLabel(item, i)}: in and out are too close`)
        }
        // Like a card's duration, `holdEnd` is the still time without the
        // transition to the next item: the transition overlaps the held
        // frame added after it, not the hold itself.
        const holdEnd = sec(item.holdEnd ?? preset.clip.holdEnd, fps)
        const holdFrames = holdEnd > 0 ? holdEnd + exitFrames(i) : 0
        if (item.clicks?.length) {
          warnings.push(
            `${itemLabel(item, i)}: clicks are not rendered ` +
              `(use the click highlight of the screen recorder)`,
          )
        }
        // Shots are timed by the recording, moves by the output.
        const camera = (item.camera ?? []).map((shot): CameraKey => {
          const move = shot.move ?? preset.camera.move
          return {
            frame: outputFrameAt(pieces, shot.t, fps),
            moveFrames: move === "cut" ? 0 : sec(move.duration, fps),
            easing:
              move === "cut"
                ? "linear"
                : (move.easing ?? preset.camera.move.easing),
            shot,
          }
        })
        const frames = playFrames + holdFrames
        // Captions are timed by the recording, like shots. One that lasts
        // to `out` stays through the hold.
        const captions = (item.captions ?? []).map((c, n): ResolvedCaption => ({
          from: outputFrameAt(pieces, c.from, fps),
          to: c.to >= item.out ? frames : outputFrameAt(pieces, c.to, fps),
          text: localize(
            c.text,
            c.translations,
            locale,
            `${itemLabel(item, i)} captions[${n}]`,
            warnings,
          ),
        }))
        return {
          type: "clip",
          frames,
          enter,
          src: item.src,
          pieces,
          playFrames,
          holdSrcFrame: Math.max(0, sec(item.out, fps) - 1),
          holdFrames,
          camera,
          captions,
        }
      }
    }
  })

  // A transition can't be longer than either of the items it joins.
  for (let i = 1; i < items.length; i++) {
    const t = items[i].enter.frames
    if (t > items[i - 1].frames || t > items[i].frames) {
      throw new Error(
        `${itemLabel(timeline[i], i)}: the transition (${t} frames) is longer ` +
          `than this item or the previous one`,
      )
    }
  }

  // Transitions on both sides of an item must not overlap each other.
  for (let i = 0; i < items.length; i++) {
    const both = enterFrames(i) + exitFrames(i)
    if (both > items[i].frames) {
      throw new Error(
        `${itemLabel(timeline[i], i)}: the transitions before and after ` +
          `(${both} frames) are longer than this item (${items[i].frames} frames)`,
      )
    }
  }

  const durationInFrames =
    items.reduce((sum, item) => sum + item.frames, 0) -
    items.reduce((sum, item) => sum + item.enter.frames, 0)

  return {
    locale,
    width,
    height,
    fps,
    background: spec.output.background ?? DEFAULT_BACKGROUND,
    durationInFrames,
    fadeInFrames: fadeIn,
    showCaptions: spec.captions !== "hide",
    items,
    warnings,
  }
}

/**
 * Frame of the output video at which each item's sequence starts. With a
 * transition, it starts while the previous item is still ending.
 */
export function itemStartFrames(items: ResolvedItem[]): number[] {
  const starts: number[] = []
  let end = 0
  for (const item of items) {
    const start = end - item.enter.frames
    starts.push(start)
    end = start + item.frames
  }
  return starts
}
