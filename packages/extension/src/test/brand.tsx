import type { ReactElement } from "react"
import { render } from "@testing-library/react"
import { COLORS } from "@shared/branding"
import { themeContext, type ResolvedTheme } from "@/hooks/themeContext"

/** Render under the given resolved color theme. */
export const renderWithTheme = (ui: ReactElement, theme: ResolvedTheme) =>
  render(<themeContext.Provider value={theme}>{ui}</themeContext.Provider>)

/** Stroke colors of the brand mark paths (brackets, accent, chevron). */
export const markStrokes = (root: ParentNode) =>
  Array.from(root.querySelectorAll("svg path[stroke]")).map((p) =>
    p.getAttribute("stroke"),
  )

/** Mark strokes per theme: the primary mark, and the reverse mark. */
export const MARK_STROKES: Record<ResolvedTheme, string[]> = {
  light: [COLORS.graphite, COLORS.deepBlue, COLORS.graphite],
  dark: [COLORS.white, COLORS.softBlue, COLORS.white],
}
