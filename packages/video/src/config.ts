/** Shared render settings of all compositions. */
export const FPS = 30

/** Output sizes. */
export const SIZES = {
  /** 16:9 — Chrome Web Store (YouTube), Product Hunt. */
  landscape: { width: 1920, height: 1080 },
  /** 4:3 — same aspect as the LP videos. */
  standard: { width: 1440, height: 1080 },
} as const
