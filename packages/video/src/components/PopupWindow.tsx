import React from "react"
import { interpolate } from "remotion"
import { ExternalLink } from "lucide-react"
import { TrafficLights } from "./BrowserWindow"
import { fonts, shadows } from "../theme"

type PopupWindowProps = {
  title: string
  /** 0..1 appear animation. The window stays mounted while 0. */
  appear: number
  /** 0..1 page load progress shown as a bar under the title bar. */
  loading?: number
  style?: React.CSSProperties
  children: React.ReactNode
}

const TITLE_BAR_HEIGHT = 34

/**
 * The popup window that Selection Command opens for search results
 * (a Chrome window of type "popup" with the extension's "Open in Tab" button).
 */
export const PopupWindow = React.forwardRef<HTMLDivElement, PopupWindowProps>(
  function PopupWindow({ title, appear, loading, style, children }, ref) {
    const scale = interpolate(appear, [0, 1], [0.94, 1])
    const showBar = loading != null && loading > 0 && loading < 1
    return (
      <div
        ref={ref}
        style={{
          position: "absolute",
          display: "flex",
          flexDirection: "column",
          borderRadius: 10,
          overflow: "hidden",
          background: "#fff",
          boxShadow: shadows.window,
          border: "1px solid rgba(0,0,0,0.08)",
          opacity: appear,
          transform: `scale(${scale})`,
          transformOrigin: "0 0",
          fontFamily: fonts.ui,
          ...style,
        }}
      >
        <div
          style={{
            height: TITLE_BAR_HEIGHT,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            padding: "0 12px",
            background: "#f1f3f4",
            borderBottom: "1px solid #e3e5e8",
            position: "relative",
          }}
        >
          <TrafficLights />
          <span
            style={{
              position: "absolute",
              left: 80,
              right: 80,
              textAlign: "center",
              fontSize: 13,
              fontWeight: 500,
              color: "#3c4043",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {title}
          </span>
        </div>
        <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
          {showBar && (
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                height: 3,
                width: `${loading * 100}%`,
                background: "#1a73e8",
                zIndex: 2,
              }}
            />
          )}
          {/* "Open in Tab" button injected by the extension. */}
          <div
            style={{
              position: "absolute",
              top: 8,
              right: 10,
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "3px 8px",
              borderRadius: 6,
              background: "rgba(255,255,255,0.92)",
              border: "1px solid #e5e7eb",
              fontSize: 11,
              color: "#475569",
            }}
          >
            <ExternalLink size={11} />
            Open in Tab
          </div>
          {children}
        </div>
      </div>
    )
  },
)
