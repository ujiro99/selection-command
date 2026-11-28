import React from "react"
import { Img, staticFile } from "remotion"
import {
  ArrowLeft,
  ArrowRight,
  EllipsisVertical,
  Lock,
  Puzzle,
  RotateCw,
  Star,
  X,
} from "lucide-react"
import { colors, fonts, shadows } from "../theme"

type BrowserWindowProps = {
  url: string
  tabTitle: string
  /** Element shown as the tab favicon. */
  favicon?: React.ReactNode
  /** Show the Selection Command icon pinned in the toolbar. */
  showExtensionIcon?: boolean
  style?: React.CSSProperties
  children: React.ReactNode
}

const TAB_STRIP_HEIGHT = 44
const TOOLBAR_HEIGHT = 48

/** A simplified Chrome window: tab strip, toolbar with omnibox, and content. */
export function BrowserWindow({
  url,
  tabTitle,
  favicon,
  showExtensionIcon = true,
  style,
  children,
}: BrowserWindowProps) {
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        flexDirection: "column",
        borderRadius: 12,
        overflow: "hidden",
        background: colors.chromeFrame,
        boxShadow: shadows.window,
        fontFamily: fonts.ui,
        ...style,
      }}
    >
      {/* Tab strip */}
      <div
        style={{
          height: TAB_STRIP_HEIGHT,
          display: "flex",
          alignItems: "flex-end",
          paddingLeft: 16,
          gap: 12,
          flexShrink: 0,
        }}
      >
        <TrafficLights style={{ alignSelf: "center", marginRight: 8 }} />
        <div
          style={{
            height: 36,
            width: 260,
            background: colors.chromeToolbar,
            borderRadius: "10px 10px 0 0",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "0 12px",
            fontSize: 13,
            color: colors.text,
          }}
        >
          <span style={{ width: 16, height: 16, display: "flex" }}>
            {favicon}
          </span>
          <span
            style={{
              flex: 1,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {tabTitle}
          </span>
          <X size={14} color={colors.textMuted} />
        </div>
      </div>

      {/* Toolbar */}
      <div
        style={{
          height: TOOLBAR_HEIGHT,
          background: colors.chromeToolbar,
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "0 14px",
          flexShrink: 0,
          borderBottom: "1px solid #e5e7eb",
          color: "#5f6368",
        }}
      >
        <ArrowLeft size={18} />
        <ArrowRight size={18} color="#bdc1c6" />
        <RotateCw size={16} />
        <div
          style={{
            flex: 1,
            height: 34,
            borderRadius: 17,
            background: colors.chromeOmnibox,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 14px",
            fontSize: 14,
            color: colors.text,
          }}
        >
          <Lock size={13} color="#5f6368" />
          <span style={{ flex: 1 }}>{url}</span>
          <Star size={15} color="#5f6368" />
        </div>
        {showExtensionIcon && (
          <Img
            src={staticFile("icon128.png")}
            style={{ width: 18, height: 18, borderRadius: 4 }}
          />
        )}
        <Puzzle size={17} />
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: "50%",
            background: "linear-gradient(135deg, #a5b4fc, #67e8f9)",
          }}
        />
        <EllipsisVertical size={17} />
      </div>

      {/* Page */}
      <div
        style={{
          position: "relative",
          flex: 1,
          background: colors.background,
          overflow: "hidden",
        }}
      >
        {children}
      </div>
    </div>
  )
}

export function TrafficLights({ style }: { style?: React.CSSProperties }) {
  const dot = (color: string) => (
    <span
      style={{
        width: 12,
        height: 12,
        borderRadius: "50%",
        background: color,
        display: "inline-block",
      }}
    />
  )
  return (
    <span style={{ display: "inline-flex", gap: 8, ...style }}>
      {dot("#ff5f57")}
      {dot("#febc2e")}
      {dot("#28c840")}
    </span>
  )
}
