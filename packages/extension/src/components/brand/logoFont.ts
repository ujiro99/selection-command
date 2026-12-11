// DM Sans 600 (14pt optical size, as served by Google Fonts), subset to the
// glyphs of "Selection Command" plus "0", which defines the ch unit of the
// logo's spacing. See fonts/README.md. Inlined as a data URL, so it needs no
// web accessible resource.
import fontUrl from "./fonts/dm-sans-logo-600.woff2?inline"

export const LOGO_FONT_FAMILY = '"DM Sans Logo", sans-serif'

let registered = false

/**
 * Register the logo font on the document. A stylesheet @font-face would not
 * work in content scripts: Chrome ignores @font-face inside shadow roots,
 * while fonts added to document.fonts are also available in shadow trees.
 */
export function registerLogoFont(): void {
  if (registered || typeof FontFace === "undefined") return
  registered = true
  const face = new FontFace("DM Sans Logo", `url(${fontUrl})`, {
    weight: "600",
    style: "normal",
    display: "block",
  })
  document.fonts.add(face)
  // Start loading now; a failure (e.g. a page's CSP) leaves the fallback font.
  face.load().catch(() => {})
}
