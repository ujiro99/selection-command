export const COLORS = {
  graphite: "#292929",
  softBlue: "#80B5EB",
  deepBlue: "#397DBF",
  white: "#FFFFFF",
} as const

function mark(foreground: string, accent: string) {
  return `<g fill="none" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
    <path d="M37 26H35A18 18 0 0 0 17 44V84A18 18 0 0 0 35 102H37M91 26H93A18 18 0 0 1 111 44V84A18 18 0 0 1 93 102H91" stroke="${foreground}"/>
    <path d="M43 45L61 64L43 83" stroke="${accent}"/>
    <path d="M70 45L88 64L70 83" stroke="${foreground}"/>
  </g>`
}

// The toolbar border is a separate contrast aid, not a brand color.
const toolbar = `<rect x=".25" y=".25" width="15.5" height="15.5" rx="3.5" fill="${COLORS.graphite}" stroke="#737373" stroke-width=".5"/>
  <g fill="none" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.75 3.2H3.5Q1.7 3.2 1.7 5V11Q1.7 12.8 3.5 12.8H3.75M12.25 3.2H12.5Q14.3 3.2 14.3 5V11Q14.3 12.8 12.5 12.8H12.25" stroke="${COLORS.white}"/>
    <path d="M4.7 5.7L6.9 8L4.7 10.3" stroke="${COLORS.softBlue}"/>
    <path d="M8.6 5.7L10.8 8L8.6 10.3" stroke="${COLORS.white}"/>
  </g>`

export type AssetId =
  | "mark-light"
  | "mark-dark"
  | "mark-mono"
  | "app-icon"
  | "toolbar-icon"

export interface Asset {
  id: AssetId
  title: string
  viewBox: number
  sizes: readonly number[]
  background: string
  body: string
}

export const ASSETS: readonly Asset[] = [
  {
    id: "mark-light",
    title: "Primary mark",
    viewBox: 128,
    sizes: [128, 256],
    background: COLORS.white,
    body: mark(COLORS.graphite, COLORS.deepBlue),
  },
  {
    id: "mark-dark",
    title: "Reverse mark",
    viewBox: 128,
    sizes: [128, 256],
    background: COLORS.graphite,
    body: mark(COLORS.white, COLORS.softBlue),
  },
  {
    id: "mark-mono",
    title: "Monochrome",
    viewBox: 128,
    sizes: [128, 256],
    background: COLORS.white,
    body: mark(COLORS.graphite, COLORS.graphite),
  },
  {
    id: "app-icon",
    title: "Store / app icon",
    viewBox: 128,
    sizes: [48, 128],
    background: "#E8E8E8",
    body: `<rect x="16" y="16" width="96" height="96" rx="22" fill="${COLORS.graphite}"/><g transform="translate(22 22) scale(.65625)">${mark(COLORS.white, COLORS.softBlue)}</g>`,
  },
  {
    id: "toolbar-icon",
    title: "Micro icon",
    viewBox: 16,
    sizes: [16, 32],
    background: "#E8E8E8",
    body: toolbar,
  },
]

export function getAsset(id: AssetId): Asset {
  const asset = ASSETS.find((item) => item.id === id)
  if (!asset) throw new Error(`Unknown branding asset: ${id}`)
  return asset
}

/** Keep the export independent from the surrounding preview background. */
export function svgOf(asset: Asset, size: number = asset.viewBox) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${asset.viewBox} ${asset.viewBox}">${asset.body}</svg>`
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
