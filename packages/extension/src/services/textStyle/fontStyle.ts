import { isInputOrTextarea } from "@/services/dom"

/*
 * The font styles of an element, as the "Get Text Styles" command shows them.
 * Runs on the page the element is in: the active font is found by drawing
 * text on a canvas.
 */

const CANVAS_OPTIONS = {
  fillStyle: "rgb(0,0,0)",
  height: 50,
  size: "40px",
  textBaseline: "top",
  width: 600,
}

function getFontOption(css: FontCSS) {
  return `${css.fontStyle} ${css.fontWeight} ${CANVAS_OPTIONS.size} ${css.fontFamily}`
}

function getCanvasData(css: FontCSS, text = "abcdefghijklmnopqrstuvwxyz") {
  const canvas = document.createElement("canvas")
  canvas.width = CANVAS_OPTIONS.width
  canvas.height = CANVAS_OPTIONS.height

  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  Object.assign(ctx, CANVAS_OPTIONS)

  ctx.font = getFontOption(css)
  ctx.fillText(text, 0, 0)

  return canvas
    .getContext("2d")
    ?.getImageData(0, 0, CANVAS_OPTIONS.width, CANVAS_OPTIONS.height).data
}

function isFontEqual(leftCss: FontCSS, rightCss: FontCSS) {
  const left = getCanvasData(leftCss)
  const right = getCanvasData(rightCss)

  if (!left || !right) return false

  if (left.length !== right.length) {
    return false
  }

  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) {
      return false
    }
  }

  return true
}

/**
 * The family of the stack that the text is drawn in: the first one that
 * draws the same with either generic fallback, i.e. that is installed.
 * The whole stack when none is found.
 */
const getActiveFont = (css: FontCSS) => {
  const stack = css.fontFamily.split(/,\s*/)

  for (let f = 0; f < stack.length; f++) {
    const serifStyle = {
      ...css,
      fontFamily: stack[f] + ", serif",
    }
    const sansSerifStyle = {
      ...css,
      fontFamily: stack[f] + ", sans-serif",
    }

    if (
      isFontEqual(serifStyle, sansSerifStyle) &&
      isFontEqual(serifStyle, css)
    ) {
      return stack[f]
    }
  }
  return css.fontFamily
}

/** The font styles the element is shown in. */
export function getFontCSS(element: Element): FontCSS {
  const computed = getComputedStyle(element)

  return {
    fontFamily: getActiveFont(computed),
    fontWeight: computed.getPropertyValue("font-weight") || "normal",
    fontStyle: computed.getPropertyValue("font-style") || "normal",
    fontSize: computed.getPropertyValue("font-size"),
    color: computed.getPropertyValue("color"),
    lineHeight: computed.getPropertyValue("line-height"),
    letterSpacing: computed.getPropertyValue("letter-spacing"),
  }
}

/**
 * The element the selection is in, as the menu takes it (see SelectAnchor):
 * the parent of where the selection starts, or the focused text field.
 */
export function getSelectionElement(): Element | null {
  const active = document.activeElement
  if (isInputOrTextarea(active)) return active
  const s = document.getSelection()
  if (s == null || s.rangeCount === 0) return null
  return s.getRangeAt(0).startContainer.parentElement
}

/**
 * A short summary of the styles for the menu item, e.g. "Inter · 16px":
 * the first family without quotes, and the size.
 */
export function summarizeFontCSS(css: FontCSS): string {
  const family = css.fontFamily
    .split(",")[0]
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2")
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
