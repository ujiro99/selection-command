/*
 * The font styles of an element, as the "Get Text Styles" command shows them.
 * Runs on the page the element is in: the active font is found by drawing
 * text on a canvas.
 */

const CANVAS = { width: 600, height: 50 }
const FONT_SIZE = "40px"
const SAMPLE_TEXT = "abcdefghijklmnopqrstuvwxyz"

/** The styles that decide which font the text is drawn in. */
type FontStyles = Pick<FontCSS, "fontFamily" | "fontStyle" | "fontWeight">

/**
 * The families of a font-family value, as written. A quoted name may contain
 * commas, e.g. "Calibri,Bold".
 */
const splitFontFamilies = (fontFamily: string): string[] =>
  (
    fontFamily.match(/(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^,"'])+/g) ?? []
  ).map((family) => family.trim())

/**
 * Returns a function that draws the sample text in a font family and reads
 * its pixels. One canvas is used for all of them. null without a canvas.
 */
function createFontDrawer({ fontStyle, fontWeight }: FontStyles) {
  const canvas = document.createElement("canvas")
  canvas.width = CANVAS.width
  canvas.height = CANVAS.height
  // The pixels are read back after each drawing.
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  ctx.fillStyle = "rgb(0,0,0)"
  ctx.textBaseline = "top"

  return (fontFamily: string): Uint8ClampedArray => {
    ctx.clearRect(0, 0, CANVAS.width, CANVAS.height)
    // An invalid font is ignored: do not draw in the previous one instead.
    ctx.font = "10px sans-serif"
    ctx.font = `${fontStyle} ${fontWeight} ${FONT_SIZE} ${fontFamily}`
    ctx.fillText(SAMPLE_TEXT, 0, 0)
    return ctx.getImageData(0, 0, CANVAS.width, CANVAS.height).data
  }
}

const isSamePixels = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
  a.length === b.length && a.every((v, i) => v === b[i])

/**
 * The family of the stack that the text is drawn in: the first one that
 * draws the same with either generic fallback, i.e. that is installed.
 * The whole stack when none is found.
 */
function getActiveFont(styles: FontStyles): string {
  const draw = createFontDrawer(styles)
  if (draw == null) return styles.fontFamily

  // Drawn only once a family is found to be installed.
  let whole: Uint8ClampedArray | undefined
  for (const family of splitFontFamilies(styles.fontFamily)) {
    const serif = draw(`${family}, serif`)
    if (!isSamePixels(serif, draw(`${family}, sans-serif`))) continue
    whole ??= draw(styles.fontFamily)
    if (isSamePixels(serif, whole)) return family
  }
  return styles.fontFamily
}

/** The font styles the element is shown in. */
export function getFontCSS(element: Element): FontCSS {
  const computed = getComputedStyle(element)

  const fontWeight = computed.getPropertyValue("font-weight") || "normal"
  const fontStyle = computed.getPropertyValue("font-style") || "normal"

  return {
    fontFamily: getActiveFont({
      fontFamily: computed.fontFamily,
      fontWeight,
      fontStyle,
    }),
    fontWeight,
    fontStyle,
    fontSize: computed.getPropertyValue("font-size"),
    color: computed.getPropertyValue("color"),
    lineHeight: computed.getPropertyValue("line-height"),
    letterSpacing: computed.getPropertyValue("letter-spacing"),
  }
}

/**
 * A short summary of the styles for the menu item, e.g. "Inter · 16px":
 * the first family without quotes, and the size.
 */
export function summarizeFontCSS(css: FontCSS): string {
  const family = splitFontFamilies(css.fontFamily)[0]?.replace(
    /^(["'])(.*)\1$/,
    "$2",
  )
  return [family, css.fontSize].filter(Boolean).join(" · ")
}

/** The styles, in the order to show and copy them. */
const FONT_PROPERTIES = [
  "fontFamily",
  "fontWeight",
  "fontStyle",
  "fontSize",
  "color",
  "lineHeight",
  "letterSpacing",
] as const satisfies readonly (keyof FontCSS)[]

/**
 * The styles as pairs in a fixed order: the order of the object's keys is
 * lost when the styles are passed to the hover card window.
 */
export const fontStyleEntries = (css: FontCSS) =>
  FONT_PROPERTIES.map((key) => [key, css[key]] as const)

/** "fontFamily" → "Font Family", the name shown in the table. */
export const fontPropertyName = (key: string): string =>
  key.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase())

/** "fontFamily" → "font-family", the CSS property. */
const toCssProperty = (key: string): string =>
  key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** The styles as CSS declarations, one per line, to copy. */
export const toCssText = (css: FontCSS): string =>
  fontStyleEntries(css)
    .map(([key, value]) => `${toCssProperty(key)}: ${value};`)
    .join("\n")
