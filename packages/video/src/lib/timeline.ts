import { Easing, interpolate } from "remotion"

export type EasingFn = (t: number) => number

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
