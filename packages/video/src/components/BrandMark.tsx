import type { CSSProperties, ReactElement } from "react"
import {
  DEFAULT_TUNING,
  type Asset,
  type SvgNode,
  type Tuning,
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

type BrandMarkProps = {
  asset: Asset
  /** Pixel size, or any CSS length such as "1.6em". */
  size: number | string
  tuning?: Tuning
  style?: CSSProperties
}

/** A brand asset as inline SVG, from the same tree as the branding page. */
export function BrandMark({
  asset,
  size,
  tuning = DEFAULT_TUNING,
  style,
}: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${asset.viewBox} ${asset.viewBox}`}
      style={style}
      aria-hidden
    >
      {asset.body(tuning).map((node, i) => (
        <SvgElement key={i} node={node} />
      ))}
    </svg>
  )
}
