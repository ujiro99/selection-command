import { loadFont as loadInter } from "@remotion/google-fonts/Inter"
import { loadFont as loadRoboto } from "@remotion/google-fonts/Roboto"
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono"

/*
 * Design tokens shared by every video.
 * Keep brand values in sync with the extension icon / logo.
 */

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
})
const roboto = loadRoboto("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
})
const mono = loadMono("normal", {
  weights: ["500", "600"],
  subsets: ["latin"],
})

/** Resolves when the UI font (Inter) is loaded, e.g. for measuring text. */
export const uiFontReady = inter.waitUntilDone()

/** Family name of the UI font, without fallbacks (for measuring text). */
export const uiFontFamily = inter.fontFamily

export const fonts = {
  /** Titles, captions and the extension UI. */
  ui: `${inter.fontFamily}, system-ui, sans-serif`,
  /** Third-party pages (Google, etc.). */
  web: `${roboto.fontFamily}, Arial, sans-serif`,
  /** Matches the monospace wordmark of the logo. */
  mono: `${mono.fontFamily}, monospace`,
}

export const colors = {
  /** Brand gradient of the extension icon. */
  brandFrom: "#3f51b5",
  brandTo: "#00bcd4",
  brandGradient: "linear-gradient(135deg, #3f51b5 0%, #00bcd4 100%)",
  /** Highlight color used behind "Command" in the logo. */
  brandTint: "#d0e7f3",

  text: "#1f2937",
  textMuted: "#6b7280",
  /** Big title text, as in the LP videos. */
  title: "#3a3a3a",

  background: "#ffffff",
  desktop: "#e9edf3",

  /** Chrome's default text selection color. */
  selection: "#b3d7ff",

  // Extension popup menu (see packages/extension/src/components/Popup.module.css)
  menuBg: "#ffffff",
  menuBorder: "hsl(220 14% 96%)",
  menuFont: "#0f172a",
  menuHover: "hsl(0 0% 94%)",

  // Chrome browser frame
  chromeFrame: "#dfe3e8",
  chromeToolbar: "#ffffff",
  chromeOmnibox: "#eef1f4",
} as const

export const shadows = {
  menu: "0 4px 12px rgba(15, 23, 42, 0.12), 0 1px 3px rgba(15, 23, 42, 0.08)",
  window:
    "0 24px 60px rgba(15, 23, 42, 0.22), 0 6px 18px rgba(15, 23, 42, 0.12)",
  card: "0 18px 50px rgba(15, 23, 42, 0.14)",
} as const
