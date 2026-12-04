import { DM_Sans } from "next/font/google"

/**
 * Brand typeface. Loaded once as a variable font so every weight is
 * available (600 for the wordmark, 300 for "Hub", 500-800 for copy).
 */
export const brandFont = DM_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-brand",
})
