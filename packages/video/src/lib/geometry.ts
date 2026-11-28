import type { Point } from "./timeline"

export type Rect = { x: number; y: number; width: number; height: number }

export const EMPTY_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 }

/**
 * A point inside a rect, given as fractions of its size.
 * `pointIn(rect, 0.5, 0.5)` is the center.
 */
export function pointIn(rect: Rect, fx = 0.5, fy = 0.5): Point {
  return { x: rect.x + rect.width * fx, y: rect.y + rect.height * fy }
}

export function isSameRect(a: Rect, b: Rect): boolean {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  )
}

/** Smallest rect that contains all the given rects. */
export function unionRect(...rects: Rect[]): Rect {
  const left = Math.min(...rects.map((r) => r.x))
  const top = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Zoom level that fits `rect` (plus `padding` on each side) into a frame of
 * `frameWidth` x `frameHeight`.
 */
export function zoomToFit(
  rect: Rect,
  frameWidth: number,
  frameHeight: number,
  padding = 0,
): number {
  return Math.min(
    frameWidth / (rect.width + padding * 2),
    frameHeight / (rect.height + padding * 2),
  )
}
