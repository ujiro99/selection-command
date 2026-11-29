import { Easing as RemotionEasing, interpolate } from "remotion"
import type { Easing, Shot } from "./schema"

/*
 * Camera of a clip (EditSpec `clip.camera`): which part of the recording
 * is shown at each frame.
 */

export type Size = { width: number; height: number }

/**
 * Framing of the recording. `zoom` 1 = the whole recording fits the
 * output; `cx` / `cy` = point of the recording at the output's center,
 * 0..1 of the recording's size.
 */
export type View = { zoom: number; cx: number; cy: number }

export const FULL_VIEW: View = { zoom: 1, cx: 0.5, cy: 0.5 }

/** A shot placed on the clip's output frames. */
export type CameraKey = {
  /** Start of the move, frames from the clip's start. */
  frame: number
  /** Length of the move. 0 = cut. */
  moveFrames: number
  easing: Easing
  shot: Shot
}

const EASINGS: Record<Easing, (t: number) => number> = {
  linear: RemotionEasing.linear,
  // Same curves as CSS ease-in / ease-out / ease-in-out.
  easeIn: RemotionEasing.bezier(0.42, 0, 1, 1),
  easeOut: RemotionEasing.bezier(0, 0, 0.58, 1),
  easeInOut: RemotionEasing.bezier(0.42, 0, 0.58, 1),
}

/** Scale that fits the whole recording into the output. */
function fitScale(rec: Size, out: Size): number {
  return Math.min(out.width / rec.width, out.height / rec.height)
}

/** View of a shot, before clamping. */
export function shotView(shot: Shot, rec: Size, out: Size): View {
  if ("full" in shot) return FULL_VIEW
  if ("zoom" in shot) {
    return { zoom: shot.zoom, cx: shot.center[0], cy: shot.center[1] }
  }
  // Largest zoom at which the whole region is still visible. The region
  // widens in the other direction to match the output's aspect.
  const [x, y, w, h] = shot.region
  const s = fitScale(rec, out)
  const zoom = Math.min(
    w > 0 ? out.width / (s * w * rec.width) : Infinity,
    h > 0 ? out.height / (s * h * rec.height) : Infinity,
  )
  return {
    zoom: Number.isFinite(zoom) ? zoom : 1,
    cx: x + w / 2,
    cy: y + h / 2,
  }
}

/**
 * Keep the view inside the recording: zoom >= 1, and the center moved in
 * so that nothing outside the recording is shown.
 */
export function clampView(view: View, rec: Size, out: Size): View {
  const zoom = Math.max(1, view.zoom)
  const scale = fitScale(rec, out) * zoom
  const clamp = (c: number, recLength: number, outLength: number) => {
    const shown = outLength / (recLength * scale) // 0..1 of the recording
    if (shown >= 1) return 0.5
    return Math.min(1 - shown / 2, Math.max(shown / 2, c))
  }
  return {
    zoom,
    cx: clamp(view.cx, rec.width, out.width),
    cy: clamp(view.cy, rec.height, out.height),
  }
}

/** Interpolate two views. Zoom changes at a constant ratio. */
function mixViews(a: View, b: View, t: number): View {
  return {
    zoom: a.zoom * Math.pow(b.zoom / a.zoom, t),
    cx: a.cx + (b.cx - a.cx) * t,
    cy: a.cy + (b.cy - a.cy) * t,
  }
}

/**
 * View at `frame` (from the clip's start). Before the first shot the whole
 * recording is shown. A shot that starts during the previous move starts
 * from where that move is.
 */
export function cameraViewAt(
  keys: CameraKey[],
  frame: number,
  rec: Size,
  out: Size,
): View {
  const sorted = [...keys].sort((a, b) => a.frame - b.frame)
  let from = FULL_VIEW
  let to = FULL_VIEW
  let start = 0
  let length = 0
  let easing = EASINGS.linear

  const at = (f: number): View => {
    if (length <= 0 || f >= start + length) return to
    if (f <= start) return from
    const t = interpolate(f, [start, start + length], [0, 1], { easing })
    return mixViews(from, to, t)
  }

  for (const key of sorted) {
    if (key.frame > frame) break
    from = at(key.frame)
    to = clampView(shotView(key.shot, rec, out), rec, out)
    start = key.frame
    length = key.moveFrames
    easing = EASINGS[key.easing]
  }
  return clampView(at(frame), rec, out)
}

/**
 * Size and position of the recording in the output for a view, in output
 * pixels.
 */
export function viewLayout(
  view: View,
  rec: Size,
  out: Size,
): { left: number; top: number; width: number; height: number } {
  const scale = fitScale(rec, out) * view.zoom
  const width = rec.width * scale
  const height = rec.height * scale
  return {
    left: out.width / 2 - view.cx * width,
    top: out.height / 2 - view.cy * height,
    width,
    height,
  }
}
