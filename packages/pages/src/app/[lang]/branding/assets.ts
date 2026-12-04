export const COLORS = {
  graphite: "#292929",
  softBlue: "#80B5EB",
  deepBlue: "#397DBF",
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
}

export const DEFAULT_TUNING: Tuning = {
  markStroke: 12,
  markPadding: 17,
  appInset: 16,
  appRadius: 22,
  appStroke: 7.875,
  appPadding: 17.15625,
  microStroke: 1.35,
  microPadding: 1.7,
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
]

// Half the distance between the bracket stroke centers in the source geometry.
const MARK_CENTER = 64
const MARK_HALF_EXTENT = 47 // 64 - 17
const MICRO_CENTER = 8
const MICRO_HALF_EXTENT = 6.3 // 8 - 1.7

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
): SvgNode {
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
      { tag: "path", attrs: { d: "M43 45L61 64L43 83", stroke: accent } },
      { tag: "path", attrs: { d: "M70 45L88 64L70 83", stroke: foreground } },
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
    mark(COLORS.white, COLORS.softBlue, t.appStroke, scale),
  ]
}

// The toolbar border is a separate contrast aid, not a brand color.
function microIcon(t: Tuning): SvgNode[] {
  const scale = (MICRO_CENTER - t.microPadding) / MICRO_HALF_EXTENT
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
            d: "M3.75 3.2H3.5Q1.7 3.2 1.7 5V11Q1.7 12.8 3.5 12.8H3.75M12.25 3.2H12.5Q14.3 3.2 14.3 5V11Q14.3 12.8 12.5 12.8H12.25",
            stroke: COLORS.white,
          },
        },
        {
          tag: "path",
          attrs: { d: "M4.7 5.7L6.9 8L4.7 10.3", stroke: COLORS.softBlue },
        },
        {
          tag: "path",
          attrs: { d: "M8.6 5.7L10.8 8L8.6 10.3", stroke: COLORS.white },
        },
      ],
    },
  ]
}

export type AssetId =
  "mark-light" | "mark-dark" | "mark-mono" | "app-icon" | "toolbar-icon"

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
    body: standaloneMark(COLORS.graphite, COLORS.graphite),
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
    body: microIcon,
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

export const MANIFEST_EXAMPLE = {
  icons: {
    "16": "icons/toolbar-icon-16.png",
    "32": "icons/toolbar-icon-32.png",
    "48": "icons/app-icon-48.png",
    "128": "icons/app-icon-128.png",
  },
  action: {
    default_icon: {
      "16": "icons/toolbar-icon-16.png",
      "32": "icons/toolbar-icon-32.png",
    },
  },
}
