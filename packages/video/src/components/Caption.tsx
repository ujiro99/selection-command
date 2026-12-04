import React from "react"
import { useCurrentFrame, useVideoConfig } from "remotion"
import { easeOut, progress } from "../lib/timeline"
import { useLocaleStyle } from "../i18n/locale"
import { colors } from "../theme"

type CaptionProps = {
  text: React.ReactNode
  /** Frame (relative to the parent sequence) at which the caption appears. */
  from: number
  /** Frame at which the caption disappears. */
  to: number
}

const FADE = 10

/** Lower-third caption box drawn above the camera (not zoomed). */
export function Caption({ text, from, to }: CaptionProps) {
  const frame = useCurrentFrame()
  const { width } = useVideoConfig()
  const base = width / 1920
  const { fontFamily, tracking } = useLocaleStyle()
  const visible =
    progress(frame, from, FADE, easeOut) *
    (1 - progress(frame, to - FADE, FADE))
  if (visible <= 0) return null

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 56 * base,
        display: "flex",
        justifyContent: "center",
        opacity: visible,
        transform: `translateY(${(1 - visible) * 12 * base}px)`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontFamily,
          fontSize: 38 * base,
          fontWeight: 600,
          color: "#fff",
          // Text-heavy pages behind it must not compete with the caption.
          background: colors.captionBackground,
          backdropFilter: `blur(${8 * base}px)`,
          padding: `${16 * base}px ${32 * base}px`,
          // About Tailwind's rounded-lg for this text size.
          borderRadius: 16 * base,
          boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
          letterSpacing: -0.3 * base * tracking,
          // Long captions wrap into lines of similar length, and CJK
          // punctuation doesn't start a line.
          maxWidth: "80%",
          textAlign: "center",
          textWrap: "balance",
          lineBreak: "strict",
        }}
      >
        {text}
      </div>
    </div>
  )
}
