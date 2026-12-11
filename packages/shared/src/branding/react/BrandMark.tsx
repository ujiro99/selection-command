import type { CSSProperties, ReactElement } from "react"

import {
  DEFAULT_TUNING,
  getAsset,
  type Asset,
  type AssetId,
  type SvgNode,
  type Tuning,
} from "../assets"

function SvgElement({ node }: { node: SvgNode }): ReactElement {
  const Tag = node.tag
  return (
    <Tag {...node.attrs}>
      {node.children?.map((child, i) => (
        <SvgElement key={i} node={child} />
      ))}
    </Tag>
  )
}

export interface BrandMarkProps {
  /** The asset, or its id. */
  asset: Asset | AssetId
  /** Pixel size, or any CSS length such as "1.6em". */
  size: number | string
  /** Mark geometry; defaults to the published tuning. */
  tuning?: Tuning | undefined
  className?: string
  style?: CSSProperties
  /** Set when the surrounding text already names the brand. */
  decorative?: boolean
  /** Accessible name when not decorative. */
  label?: string
}

/**
 * Render a branding asset as inline SVG, built from the same tree as the
 * branding exports. Inline SVG needs no hosted file, so it also works inside
 * the extension's content scripts and in rendered videos.
 */
export function BrandMark({
  asset,
  size,
  tuning = DEFAULT_TUNING,
  className,
  style,
  decorative = false,
  label = "Selection Command",
}: BrandMarkProps): ReactElement {
  const resolved = typeof asset === "string" ? getAsset(asset) : asset
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${resolved.viewBox} ${resolved.viewBox}`}
      className={className}
      style={style}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
    >
      {resolved.body(tuning).map((node, i) => (
        <SvgElement key={i} node={node} />
      ))}
    </svg>
  )
}
