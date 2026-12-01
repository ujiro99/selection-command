import { loadFont as loadInter } from "@remotion/google-fonts/Inter"

/*
 * Design tokens shared by every video.
 * Keep brand values in sync with the extension icon / logo.
 */

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
})

/** Resolves when the UI font (Inter) is loaded, e.g. for measuring text. */
export const uiFontReady = inter.waitUntilDone()

/** Family name of the UI font, without fallbacks (for measuring text). */
export const uiFontFamily = inter.fontFamily

export const colors = {
  /** Brand gradient of the extension icon. */
  brandGradient: "linear-gradient(135deg, #3f51b5 0%, #00bcd4 100%)",
  brandGradientUrl: "linear-gradient(160deg, #3f51b5 35%, #00bcd4 100%)",

  /** Big title text, as in the LP videos. */
  title: "#3a3a3a",

  background: "#ffffff",
} as const
