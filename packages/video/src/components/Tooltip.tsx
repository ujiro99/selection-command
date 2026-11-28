import type { Point } from "../lib/timeline"
import { fonts } from "../theme"

type TooltipProps = {
  text: string
  /** Bottom-center of the tooltip (the arrow tip). */
  anchor: Point
  opacity: number
}

/** Dark tooltip shown above a menu item, matching the extension's style. */
export function Tooltip({ text, anchor, opacity }: TooltipProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: anchor.x,
        top: anchor.y,
        transform: `translate(-50%, -100%) translateY(${(1 - opacity) * 3}px)`,
        opacity,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 20,
      }}
    >
      <div
        style={{
          background: "#1f2937",
          color: "#fff",
          fontFamily: fonts.ui,
          fontSize: 12,
          lineHeight: 1,
          padding: "6px 8px",
          borderRadius: 4,
          boxShadow: "0 4px 6px rgba(0,0,0,0.15)",
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
      <svg
        width={10}
        height={5}
        viewBox="0 0 10 5"
        style={{ display: "block" }}
      >
        <path d="M0 0 L5 5 L10 0 Z" fill="#1f2937" />
      </svg>
    </div>
  )
}
