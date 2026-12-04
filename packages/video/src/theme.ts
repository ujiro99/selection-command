import { loadFont as loadDmSans } from "@remotion/google-fonts/DMSans"
import { COLORS, skyGradient } from "@shared/branding"

/*
 * Design tokens shared by every video. Brand values come from the shared
 * brand assets (packages/shared/src/branding), as on the branding page and
 * the store images.
 */

// The brand typeface: 600 for the wordmark, 300 for "Hub", 400-800 for copy.
const dmSans = loadDmSans("normal", {
  weights: ["300", "400", "500", "600", "700", "800"],
  subsets: ["latin", "latin-ext"],
})

/** Resolves when the UI font (DM Sans) is loaded, e.g. for measuring text. */
export const uiFontReady = dmSans.waitUntilDone()

/** Family name of the UI font, without fallbacks (for measuring text). */
export const uiFontFamily = dmSans.fontFamily

export const colors = {
  /** Brand gradient: night sky to dawn, as on the promotional tiles. */
  brandGradient: skyGradient(135),
  brandGradientUrl: skyGradient(160),

  /** Big title text. */
  title: COLORS.graphite,

  /** Caption box, nearly opaque so busy pages behind it don't compete. */
  captionBackground: `${COLORS.graphite}F2`,

  background: COLORS.white,
} as const
