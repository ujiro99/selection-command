import { Easing, interpolate } from "remotion"

export type EasingFn = (t: number) => number

export type Point = { x: number; y: number }

/** Smooth ease used for most UI motion (similar to CSS `ease-in-out`). */
export const easeInOut: EasingFn = Easing.bezier(0.45, 0, 0.2, 1)
/** Ease used for things that appear (fast start, soft landing). */
export const easeOut: EasingFn = Easing.bezier(0.16, 1, 0.3, 1)

/** Convert seconds to a whole number of frames. */
export function sec(seconds: number, fps: number): number {
  return Math.round(seconds * fps)
}

/**
 * 0..1 progress of an animation that starts at `start` and lasts `duration`
 * frames. Clamped on both sides.
 */
export function progress(
  frame: number,
  start: number,
  duration: number,
  easing: EasingFn = easeInOut,
): number {
  if (duration <= 0) return frame >= start ? 1 : 0
  return interpolate(frame, [start, start + duration], [0, 1], {
    easing,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  })
}

export type Keyframe<T> = {
  frame: number
  value: T
  /** Easing of the segment that ends at this keyframe. */
  easing?: EasingFn
}

/**
 * Interpolate a number along keyframes. Each segment uses the easing of the
 * keyframe it ends on. Values are held before the first and after the last
 * keyframe.
 */
export function track(frame: number, keyframes: Keyframe<number>[]): number {
  if (keyframes.length === 0) {
    throw new Error("track() needs at least one keyframe")
  }
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame)
  if (frame <= sorted[0].frame) return sorted[0].value
  for (let i = 1; i < sorted.length; i++) {
    const from = sorted[i - 1]
    const to = sorted[i]
    if (frame <= to.frame) {
      const t = progress(frame, from.frame, to.frame - from.frame, to.easing)
      return from.value + (to.value - from.value) * t
    }
  }
  return sorted[sorted.length - 1].value
}

/** Same as `track()` for 2D points (e.g. a cursor path). */
export function trackPoint(frame: number, keyframes: Keyframe<Point>[]): Point {
  return {
    x: track(
      frame,
      keyframes.map((k) => ({ ...k, value: k.value.x })),
    ),
    y: track(
      frame,
      keyframes.map((k) => ({ ...k, value: k.value.y })),
    ),
  }
}

export type Beat = { start: number; end: number; duration: number }

/**
 * Build a sequential timeline from named beats.
 *
 * Each entry is `[name, durationInFrames]`. Entries whose name starts with
 * `_` are pauses: they advance the time but are not returned. Changing the
 * length of a beat shifts every later beat, so timing is tuned in one place.
 *
 * @example
 * const t = timeline([["intro", 30], ["_", 10], ["select", 20]])
 * t.select.start // 40
 * t.total        // 60
 */
export function timeline<const N extends string>(
  beats: ReadonlyArray<readonly [N, number]>,
): Record<Exclude<N, `_${string}`>, Beat> & { total: number } {
  let cursor = 0
  const result: Record<string, Beat> = {}
  for (const [name, duration] of beats) {
    if (duration < 0) {
      throw new Error(`Beat "${name}" has a negative duration`)
    }
    const beat = { start: cursor, end: cursor + duration, duration }
    cursor += duration
    if (name.startsWith("_")) continue
    if (name === "total") {
      throw new Error(`Beat name "total" is reserved`)
    }
    if (Object.hasOwn(result, name)) {
      throw new Error(`Beat "${name}" is defined twice`)
    }
    result[name] = beat
  }
  return Object.assign(result, { total: cursor }) as Record<
    Exclude<N, `_${string}`>,
    Beat
  > & { total: number }
}
