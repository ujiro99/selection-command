import { COLORS } from "./assets"

/** Mix two #RRGGBB colors; `amount` is the share of `to` (0 to 1). */
export function mixColors(from: string, to: string, amount: number): string {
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

/**
 * Night sky to dawn: the brand gradient on dark grounds, from a blue-black
 * night through a darkened deep blue to deep blue, all derived from
 * COLORS.deepBlue.
 */
export const SKY = {
  night: mixColors(COLORS.deepBlue, "#000000", 0.72),
  dusk: mixColors(COLORS.deepBlue, "#000000", 0.35),
  dawn: COLORS.deepBlue,
} as const

/** CSS linear gradient of SKY, at `angle` degrees. */
export function skyGradient(angle: number): string {
  return `linear-gradient(${angle}deg, ${SKY.night} 0%, ${SKY.dusk} 60%, ${SKY.dawn} 100%)`
}
