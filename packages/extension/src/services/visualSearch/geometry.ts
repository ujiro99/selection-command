/**
 * Pure geometry helpers for converting CSS viewport drag rectangles into
 * clamped pixel crop coordinates on captured tab bitmaps.
 */

export const MIN_REGION_SIZE_PX = 8

export interface ViewportRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ViewportMetrics {
  innerWidth: number
  innerHeight: number
  devicePixelRatio: number
}

export interface PixelCropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/**
 * Normalize two pointer endpoints (in CSS viewport pixels) into a rectangle
 * with non-negative width and height, regardless of drag direction.
 */
export const normalizeDragRect = (
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): ViewportRect => ({
  x: Math.min(startX, endX),
  y: Math.min(startY, endY),
  width: Math.abs(endX - startX),
  height: Math.abs(endY - startY),
})

/**
 * Whether a CSS viewport selection rectangle is large enough to capture.
 */
export const isRegionValid = (
  rect: ViewportRect,
  minSize: number = MIN_REGION_SIZE_PX,
): boolean =>
  Number.isFinite(rect.x) &&
  Number.isFinite(rect.y) &&
  Number.isFinite(rect.width) &&
  Number.isFinite(rect.height) &&
  rect.width >= minSize &&
  rect.height >= minSize

/**
 * Convert a CSS viewport rectangle into clamped bitmap pixel coordinates.
 *
 * Uses the actual ratio of captured bitmap dimensions to CSS viewport
 * dimensions (rather than trusting devicePixelRatio alone) so browser zoom
 * levels (e.g. 125%, 150%) and fractional HiDPI scaling map accurately.
 */
export const computeCropRect = (
  rect: ViewportRect,
  viewport: ViewportMetrics,
  bitmapWidth: number,
  bitmapHeight: number,
): PixelCropRect | null => {
  if (
    viewport.innerWidth <= 0 ||
    viewport.innerHeight <= 0 ||
    bitmapWidth <= 0 ||
    bitmapHeight <= 0 ||
    !isRegionValid(rect, 1)
  ) {
    return null
  }

  const scaleX = bitmapWidth / viewport.innerWidth
  const scaleY = bitmapHeight / viewport.innerHeight

  const rawLeft = Math.round(rect.x * scaleX)
  const rawTop = Math.round(rect.y * scaleY)
  const rawRight = Math.round((rect.x + rect.width) * scaleX)
  const rawBottom = Math.round((rect.y + rect.height) * scaleY)

  const sx = Math.max(0, Math.min(bitmapWidth, rawLeft))
  const sy = Math.max(0, Math.min(bitmapHeight, rawTop))
  const ex = Math.max(0, Math.min(bitmapWidth, rawRight))
  const ey = Math.max(0, Math.min(bitmapHeight, rawBottom))

  const sw = ex - sx
  const sh = ey - sy
  if (sw < 1 || sh < 1) {
    return null
  }

  return { sx, sy, sw, sh }
}
