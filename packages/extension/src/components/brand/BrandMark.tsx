import type { ReactElement } from "react"

import {
  DEFAULT_TUNING,
  getAsset,
  type AssetId,
  type SvgNode,
} from "@shared/branding"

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

interface Props {
  asset: AssetId
  /** Pixel size, or any CSS length such as "1.5em". */
  size: number | string
  className?: string
  /** Set when the surrounding text already names the brand. */
  decorative?: boolean
}

/**
 * Render a branding asset as inline SVG, built from the same tree as the
 * pages' branding exports. Inline SVG needs no web accessible resource, so it
 * also works inside content scripts.
 */
export function BrandMark({
  asset: id,
  size,
  className,
  decorative = false,
}: Props) {
  const asset = getAsset(id)
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${asset.viewBox} ${asset.viewBox}`}
      className={className}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": "Selection Command" })}
    >
      {asset.body(DEFAULT_TUNING).map((node, i) => (
        <SvgElement key={i} node={node} />
      ))}
    </svg>
  )
}
