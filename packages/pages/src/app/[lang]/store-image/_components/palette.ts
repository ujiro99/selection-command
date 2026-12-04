import type { CSSProperties } from "react"

import { COLORS } from "@/features/branding/assets"

/** Mix two #RRGGBB colors; `amount` is the share of `to` (0 to 1). */
export function mix(from: string, to: string, amount: number): string {
  const channel = (hex: string, i: number) =>
    parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return (
    "#" +
    [0, 1, 2]
      .map((i) =>
        Math.round(channel(from, i) * (1 - amount) + channel(to, i) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  )
}

const { graphite, deepBlue, softBlue, white } = COLORS

/**
 * Colors of the store images, all derived from the brand colors: graphite
 * for text and dark surfaces, its tints for neutrals, deep blue as the
 * accent on light backgrounds and soft blue on dark ones.
 */
export const PALETTE = {
  // Text and dark surfaces
  ink: graphite,
  inkSoft: mix(graphite, white, 0.18),
  muted: mix(graphite, white, 0.34),
  faint: mix(graphite, white, 0.58),
  // Neutral lines and surfaces
  lineStrong: mix(graphite, white, 0.78),
  line: mix(graphite, white, 0.88),
  surface: mix(graphite, white, 0.95),
  paper: mix(graphite, white, 0.93),
  white,
  // Accents
  accent: deepBlue,
  accentDark: mix(deepBlue, "#000000", 0.35),
  // Blue-black night sky, the dark end of the promotional tile gradient
  night: mix(deepBlue, "#000000", 0.72),
  accentOnDark: softBlue,
  accentTint: mix(deepBlue, white, 0.88),
  accentWash: mix(softBlue, white, 0.75),
  selection: mix(softBlue, white, 0.45),
  // Text on dark surfaces
  onDarkSoft: mix(white, graphite, 0.22),
} as const

/** The palette as CSS custom properties, for the stylesheets. */
export const PALETTE_VARS = {
  "--ink": PALETTE.ink,
  "--ink-soft": PALETTE.inkSoft,
  "--muted": PALETTE.muted,
  "--faint": PALETTE.faint,
  "--line-strong": PALETTE.lineStrong,
  "--line": PALETTE.line,
  "--surface": PALETTE.surface,
  "--accent": PALETTE.accent,
  "--accent-dark": PALETTE.accentDark,
  "--night": PALETTE.night,
  "--accent-on-dark": PALETTE.accentOnDark,
  "--accent-tint": PALETTE.accentTint,
  "--accent-wash": PALETTE.accentWash,
  "--selection": PALETTE.selection,
} as CSSProperties
