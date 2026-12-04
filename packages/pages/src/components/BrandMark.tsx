import type { ReactElement } from "react"

import {
  DEFAULT_TUNING,
  type Asset,
  type SvgNode,
  type Tuning,
} from "@/features/branding/assets"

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
  asset: Asset
  /** Pixel size, or any CSS length such as "1.5em". */
  size: number | string
  tuning?: Tuning
  className?: string
  /** Set when the surrounding text already names the brand. */
  decorative?: boolean
}

/** Render a branding asset as inline SVG, built from the same tree as the export. */
export function BrandMark({
  asset,
  size,
  tuning = DEFAULT_TUNING,
  className,
  decorative = false,
}: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${asset.viewBox} ${asset.viewBox}`}
      className={className}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": asset.title })}
    >
      {asset.body(tuning).map((node, i) => (
        <SvgElement key={i} node={node} />
      ))}
    </svg>
  )
}
