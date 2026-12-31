import type { CSSProperties } from "react"
import { STYLE_VARIABLE } from "@/const"
import { hexToHsl, isEmpty } from "@/lib/utils"
import type { StyleVariable } from "@/types"

type AttributesType = {
  type: "string" | "number" | "color"
  default: string | number
  /** Default in the dark theme, matching the popup's own dark colors. */
  darkDefault?: string
  max?: number
  min?: number
  step?: number
}

type AttributeMap = Record<STYLE_VARIABLE, AttributesType>

export const Attributes: AttributeMap = {
  [STYLE_VARIABLE.BACKGROUND_COLOR]: {
    type: "color",
    default: "#FFFFFF",
    darkDefault: "#23272F",
  },
  [STYLE_VARIABLE.BORDER_COLOR]: {
    type: "color",
    default: "#F3F4F6",
    darkDefault: "#3C4049",
  },
  [STYLE_VARIABLE.FONT_SCALE]: {
    type: "number",
    default: 1,
    max: 3,
    min: 0.5,
    step: 0.1,
  },
  [STYLE_VARIABLE.FONT_COLOR]: {
    type: "color",
    default: "#0F172A",
    darkDefault: "#E2E8F0",
  },
  [STYLE_VARIABLE.ICON_COLOR]: {
    type: "color",
    default: "#0F172A",
    darkDefault: "#E2E8F0",
  },
  [STYLE_VARIABLE.IMAGE_SCALE]: {
    type: "number",
    default: 1,
    max: 3,
    min: 0.5,
    step: 0.1,
  },
  [STYLE_VARIABLE.PADDING_SCALE]: {
    type: "number",
    default: 1,
    max: 3,
    min: 0.5,
    step: 0.1,
  },
  // The opacity of the menu background. Below 0.5 the menu text gets hard
  // to read on busy pages.
  [STYLE_VARIABLE.BACKGROUND_OPACITY]: {
    type: "number",
    default: 1,
    max: 1,
    min: 0.5,
    step: 0.05,
  },
  // The blur radius (px) of the page behind a translucent menu.
  [STYLE_VARIABLE.BACKGROUND_BLUR]: {
    type: "number",
    default: 0,
    max: 30,
    min: 0,
    step: 1,
  },
  // The corner radius (px) of the menu.
  [STYLE_VARIABLE.BORDER_RADIUS]: {
    type: "number",
    default: 6,
    max: 24,
    min: 0,
    step: 1,
  },
  [STYLE_VARIABLE.POPUP_DELAY]: {
    type: "number",
    default: 250,
    max: 1000,
    min: 0,
    step: 10,
  },
  [STYLE_VARIABLE.POPUP_DURATION]: {
    type: "number",
    default: 150,
    max: 1000,
    min: 0,
    step: 10,
  },
}

/** Returns the initial value of a style variable for the current theme. */
export function getDefaultValue(
  name: STYLE_VARIABLE,
  isDark: boolean,
): string | number {
  const attr = Attributes[name]
  return (isDark ? attr.darkDefault : undefined) ?? attr.default
}

/** Style variables that are also exposed as separate HSL components. */
const HSL_COMPONENT_VARIABLES: STYLE_VARIABLE[] = [
  STYLE_VARIABLE.BACKGROUND_COLOR,
  STYLE_VARIABLE.BORDER_COLOR,
  // The hover card window derives its text colors from it.
  STYLE_VARIABLE.FONT_COLOR,
]

/** Returns the configured value of a style variable, or undefined when unset. */
export function findUserStyleValue(
  userStyles: StyleVariable[] | undefined,
  name: STYLE_VARIABLE,
): string | undefined {
  return userStyles?.find((s) => s.name === name)?.value
}

/** Checks whether a style variable is set to a non-empty value. */
export function hasUserStyle(
  userStyles: StyleVariable[] | undefined,
  name: STYLE_VARIABLE,
): boolean {
  return !isEmpty(findUserStyleValue(userStyles, name))
}

/**
 * Checks whether the popup paints recolorable icons in an icon color: either
 * the user's icon color, or the dark theme's own one. Like the other dark
 * defaults, the dark theme's icon color applies even when other colors are
 * customized; otherwise the icons keep their own colors.
 */
export function usesIconColor(
  userStyles: StyleVariable[] | undefined,
  isDark: boolean,
): boolean {
  return isDark || hasUserStyle(userStyles, STYLE_VARIABLE.ICON_COLOR)
}

/**
 * Checks whether the menu blurs the page behind it: only when a blur is set
 * and the background is translucent, as the blur cannot be seen through an
 * opaque background and `backdrop-filter` is costly to draw.
 */
export function usesBackdropBlur(
  userStyles: StyleVariable[] | undefined,
): boolean {
  const valueOf = (name: STYLE_VARIABLE) =>
    toNumberValue(findUserStyleValue(userStyles, name)) ??
    Number(Attributes[name].default)
  return (
    valueOf(STYLE_VARIABLE.BACKGROUND_BLUR) > 0 &&
    valueOf(STYLE_VARIABLE.BACKGROUND_OPACITY) < 1
  )
}

/**
 * Parses the value of a number-type style variable, or returns undefined when
 * it is empty or not a number. Values may come as numbers from the number
 * inputs, despite the type.
 */
function toNumberValue(value: string | number | undefined): number | undefined {
  const str = String(value ?? "").trim()
  const num = str === "" ? NaN : Number(str)
  return Number.isFinite(num) ? num : undefined
}

/** Builds the `--sc-*` custom properties the popup and the menu are styled with. */
export function toCssVariables(
  userStyles: StyleVariable[] | undefined,
): CSSProperties | undefined {
  return userStyles?.reduce((acc: CSSProperties, cur) => {
    if (cur.value == null) return acc
    // A non-numeric value (e.g. from imported settings) would make the CSS
    // calc() using it invalid, e.g. a transparent background. Skip it, so the
    // CSS falls back to the default.
    if (
      Attributes[cur.name]?.type === "number" &&
      toNumberValue(cur.value) == null
    ) {
      return acc
    }
    const variables: Record<string, string> = {
      [`--sc-${cur.name}`]: cur.value,
    }
    if (HSL_COMPONENT_VARIABLES.includes(cur.name)) {
      const [h, s, l] = hexToHsl(cur.value)
      variables[`--sc-${cur.name}-h`] = `${h}deg`
      variables[`--sc-${cur.name}-s`] = `${s}%`
      variables[`--sc-${cur.name}-l`] = `${l}%`
    }
    return { ...acc, ...variables }
  }, {})
}
