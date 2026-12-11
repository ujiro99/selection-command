export const COLORS = {
  graphite: "#383428",
  softBlue: "#80B5EB",
  deepBlue: "#397DBF",
  // Light neutral for the first chevron of the monochrome mark.
  lightGray: "#A0A0A0",
  // Accent of the development build's toolbar icon, to tell it apart at a glance.
  devOrange: "#F2A65A",
  white: "#FFFFFF",
} as const

/**
 * A minimal SVG element tree. The same tree is rendered inline by React for
 * previews and serialized to markup for exports, so both always match.
 * Attribute names use React's camelCase; they are converted to kebab-case
 * when serialized.
 */
export interface SvgNode {
  tag: "g" | "path" | "rect"
  attrs: Record<string, string | number>
  children?: SvgNode[]
}

/** Adjustable geometry. Lengths are in each asset's own viewBox units. */
export interface Tuning {
  /** Stroke width of the standalone marks (128 grid). */
  markStroke: number
  /** Distance from the canvas edge to the bracket stroke center (128 grid). */
  markPadding: number
  /** Distance between the two chevrons' left ends (128 grid, mark units). */
  chevronGap: number
  /** Horizontal offset of the chevron pair from the center (128 grid, mark units). */
  chevronShift: number
  /** Inset of the app icon tile from the canvas edge (128 grid). */
  appInset: number
  /** Corner radius of the app icon tile (128 grid). */
  appRadius: number
  /** Stroke width of the mark on the app icon tile (128 grid). */
  appStroke: number
  /** Distance from the tile edge to the bracket stroke center (128 grid). */
  appPadding: number
  /** Stroke width of the micro icon (16 grid). */
  microStroke: number
  /** Distance from the canvas edge to the bracket stroke center (16 grid). */
  microPadding: number
  /** Corner radius of the brackets (16 grid). */
  microRadius: number
  /** Distance between the two chevrons' left ends (16 grid). */
  microChevronGap: number
  /** Horizontal offset of the chevron pair from the center (16 grid). */
  microChevronShift: number
}

export const DEFAULT_TUNING: Tuning = {
  markStroke: 11,
  markPadding: 16.75,
  chevronGap: 31,
  chevronShift: 2.75,
  appInset: 10,
  appRadius: 23.75,
  appStroke: 8.5,
  appPadding: 13.5,
  microStroke: 1.2,
  microPadding: 1.9,
  microRadius: 2.65,
  microChevronGap: 4.2,
  microChevronShift: 0.3,
}

export interface TuningField {
  key: keyof Tuning
  label: string
  group: string
  min: number
  max: number
  step: number
}

export const TUNING_FIELDS: readonly TuningField[] = [
  {
    key: "markStroke",
    label: "Stroke",
    group: "Mark",
    min: 4,
    max: 20,
    step: 0.25,
  },
  {
    key: "markPadding",
    label: "Padding",
    group: "Mark",
    min: 4,
    max: 40,
    step: 0.25,
  },
  {
    key: "chevronGap",
    label: "Chevron gap",
    group: "Mark",
    min: 20,
    max: 40,
    step: 0.25,
  },
  {
    key: "chevronShift",
    label: "Chevron shift",
    group: "Mark",
    min: -8,
    max: 8,
    step: 0.25,
  },
  {
    key: "appInset",
    label: "Tile inset",
    group: "Store / app icon",
    min: 0,
    max: 32,
    step: 0.25,
  },
  {
    key: "appRadius",
    label: "Tile radius",
    group: "Store / app icon",
    min: 0,
    max: 48,
    step: 0.25,
  },
  {
    key: "appStroke",
    label: "Stroke",
    group: "Store / app icon",
    min: 3,
    max: 16,
    step: 0.125,
  },
  {
    key: "appPadding",
    label: "Padding",
    group: "Store / app icon",
    min: 4,
    max: 32,
    step: 0.25,
  },
  {
    key: "microStroke",
    label: "Stroke",
    group: "Micro icon",
    min: 0.5,
    max: 2.5,
    step: 0.05,
  },
  {
    key: "microPadding",
    label: "Padding",
    group: "Micro icon",
    min: 0.5,
    max: 4,
    step: 0.05,
  },
  {
    key: "microRadius",
    label: "Corner radius",
    group: "Micro icon",
    min: 0.5,
    max: 3.5,
    step: 0.05,
  },
  {
    key: "microChevronGap",
    label: "Chevron gap",
    group: "Micro icon",
    min: 2.5,
    max: 6,
    step: 0.05,
  },
  {
    key: "microChevronShift",
    label: "Chevron shift",
    group: "Micro icon",
    min: -1,
    max: 1,
    step: 0.05,
  },
]

// Half the distance between the bracket stroke centers in the source geometry.
const MARK_CENTER = 64
const MARK_HALF_EXTENT = 47 // 64 - 17
const MICRO_CENTER = 8
const MICRO_HALF_EXTENT = 6.3 // 8 - 1.7

// Horizontal width of one chevron.
const MARK_CHEVRON_WIDTH = 18
const MICRO_CHEVRON_WIDTH = 2.2

// Micro bracket bounds (stroke centers) and the straight arm past each corner.
const MICRO_BRACKET = { left: 1.7, right: 14.3, top: 3.2, bottom: 12.8 }
const MICRO_ARM = 0.25

/** Both micro brackets with quadratic corners of radius `r`. */
function microBrackets(r: number) {
  const { left, right, top, bottom } = MICRO_BRACKET
  const side = (x: number, dir: 1 | -1) => {
    const corner = num(x + dir * r)
    const tip = num(x + dir * (r + MICRO_ARM))
    return (
      `M${tip} ${top}H${corner}Q${x} ${top} ${x} ${num(top + r)}` +
      `V${num(bottom - r)}Q${x} ${bottom} ${corner} ${bottom}H${tip}`
    )
  }
  return side(left, 1) + side(right, -1)
}

/** Left x of the first chevron so the pair is centered at `center + shift`. */
function chevronStart(
  center: number,
  width: number,
  gap: number,
  shift: number,
) {
  return center + shift - (gap + width) / 2
}

/** Round to avoid long floating point tails in exported markup. */
const num = (value: number) => Number(value.toFixed(6))

/** Scale about a center point: translate(c - c*s) scale(s). */
function scaleAbout(center: number, scale: number) {
  if (scale === 1) return undefined
  const offset = num(center - center * scale)
  return `translate(${offset} ${offset}) scale(${num(scale)})`
}

function withTransform(
  attrs: SvgNode["attrs"],
  transform: string | undefined,
): SvgNode["attrs"] {
  return transform ? { ...attrs, transform } : attrs
}

/**
 * The primary mark on the 128 grid, scaled about the canvas center.
 * The stroke is divided by the scale so the visible width stays `stroke`.
 */
function mark(
  foreground: string,
  accent: string,
  stroke: number,
  scale: number,
  t: Tuning,
): SvgNode {
  const x1 = num(
    chevronStart(MARK_CENTER, MARK_CHEVRON_WIDTH, t.chevronGap, t.chevronShift),
  )
  const x2 = num(x1 + t.chevronGap)
  const chevron = (x: number) =>
    `M${x} 45L${num(x + MARK_CHEVRON_WIDTH)} 64L${x} 83`
  return {
    tag: "g",
    attrs: withTransform(
      {
        fill: "none",
        strokeWidth: num(stroke / scale),
        strokeLinecap: "round",
        strokeLinejoin: "round",
      },
      scaleAbout(MARK_CENTER, scale),
    ),
    children: [
      {
        tag: "path",
        attrs: {
          d: "M37 26H35A18 18 0 0 0 17 44V84A18 18 0 0 0 35 102H37M91 26H93A18 18 0 0 1 111 44V84A18 18 0 0 1 93 102H91",
          stroke: foreground,
        },
      },
      { tag: "path", attrs: { d: chevron(x1), stroke: accent } },
      { tag: "path", attrs: { d: chevron(x2), stroke: foreground } },
    ],
  }
}

function standaloneMark(foreground: string, accent: string) {
  return (t: Tuning): SvgNode[] => [
    mark(
      foreground,
      accent,
      t.markStroke,
      (MARK_CENTER - t.markPadding) / MARK_HALF_EXTENT,
      t,
    ),
  ]
}

function appIcon(t: Tuning): SvgNode[] {
  const size = 128 - t.appInset * 2
  const scale = (MARK_CENTER - t.appInset - t.appPadding) / MARK_HALF_EXTENT
  return [
    {
      tag: "rect",
      attrs: {
        x: num(t.appInset),
        y: num(t.appInset),
        width: num(size),
        height: num(size),
        rx: num(t.appRadius),
        fill: COLORS.graphite,
      },
    },
    mark(COLORS.white, COLORS.softBlue, t.appStroke, scale, t),
  ]
}

// The toolbar border is a separate contrast aid, not a brand color.
function microIcon(accent: string) {
  return (t: Tuning): SvgNode[] => microIconBody(accent, t)
}

function microIconBody(accent: string, t: Tuning): SvgNode[] {
  const scale = (MICRO_CENTER - t.microPadding) / MICRO_HALF_EXTENT
  const x1 = num(
    chevronStart(
      MICRO_CENTER,
      MICRO_CHEVRON_WIDTH,
      t.microChevronGap,
      t.microChevronShift,
    ),
  )
  const x2 = num(x1 + t.microChevronGap)
  const chevron = (x: number) =>
    `M${x} 5.7L${num(x + MICRO_CHEVRON_WIDTH)} 8L${x} 10.3`
  return [
    {
      tag: "rect",
      attrs: {
        x: 0.25,
        y: 0.25,
        width: 15.5,
        height: 15.5,
        rx: 3.5,
        fill: COLORS.graphite,
        stroke: "#737373",
        strokeWidth: 0.5,
      },
    },
    {
      tag: "g",
      attrs: withTransform(
        {
          fill: "none",
          strokeWidth: num(t.microStroke / scale),
          strokeLinecap: "round",
          strokeLinejoin: "round",
        },
        scaleAbout(MICRO_CENTER, scale),
      ),
      children: [
        {
          tag: "path",
          attrs: {
            d: microBrackets(t.microRadius),
            stroke: COLORS.white,
          },
        },
        {
          tag: "path",
          attrs: { d: chevron(x1), stroke: accent },
        },
        {
          tag: "path",
          attrs: { d: chevron(x2), stroke: COLORS.white },
        },
      ],
    },
  ]
}

export type AssetId =
  | "mark-light"
  | "mark-dark"
  | "mark-mono"
  | "app-icon"
  | "toolbar-icon"
  | "toolbar-icon-dev"

export interface Asset {
  id: AssetId
  title: string
  viewBox: number
  sizes: readonly number[]
  background: string
  body: (tuning: Tuning) => SvgNode[]
}

export const ASSETS: readonly Asset[] = [
  {
    id: "mark-light",
    title: "Primary mark",
    viewBox: 128,
    sizes: [128, 256],
    background: COLORS.white,
    body: standaloneMark(COLORS.graphite, COLORS.deepBlue),
  },
  {
    id: "mark-dark",
    title: "Reverse mark",
    viewBox: 128,
    sizes: [128, 256],
    background: COLORS.graphite,
    body: standaloneMark(COLORS.white, COLORS.softBlue),
  },
  {
    id: "mark-mono",
    title: "Monochrome",
    viewBox: 128,
    sizes: [128, 256],
    background: COLORS.white,
    body: standaloneMark(COLORS.graphite, COLORS.lightGray),
  },
  {
    id: "app-icon",
    title: "Store / app icon",
    viewBox: 128,
    sizes: [48, 128],
    background: "#E8E8E8",
    body: appIcon,
  },
  {
    id: "toolbar-icon",
    title: "Micro icon",
    viewBox: 16,
    sizes: [16, 32],
    background: "#E8E8E8",
    body: microIcon(COLORS.softBlue),
  },
  {
    id: "toolbar-icon-dev",
    title: "Micro icon (development build)",
    viewBox: 16,
    sizes: [16, 32],
    background: "#E8E8E8",
    body: microIcon(COLORS.devOrange),
  },
]

export function getAsset(id: AssetId): Asset {
  const asset = ASSETS.find((item) => item.id === id)
  if (!asset) throw new Error(`Unknown branding asset: ${id}`)
  return asset
}

const kebab = (name: string) =>
  name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

const escapeAttr = (value: string | number) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")

export function nodeToMarkup(node: SvgNode): string {
  const attrs = Object.entries(node.attrs)
    .map(([name, value]) => ` ${kebab(name)}="${escapeAttr(value)}"`)
    .join("")
  const children = node.children?.map(nodeToMarkup).join("") ?? ""
  return children
    ? `<${node.tag}${attrs}>${children}</${node.tag}>`
    : `<${node.tag}${attrs}/>`
}

/** Keep the export independent from the surrounding preview background. */
export function svgOf(
  asset: Asset,
  size: number = asset.viewBox,
  tuning: Tuning = DEFAULT_TUNING,
) {
  const body = asset.body(tuning).map(nodeToMarkup).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${asset.viewBox} ${asset.viewBox}">${body}</svg>`
}
