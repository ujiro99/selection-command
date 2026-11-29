import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { easeOut, progress } from "../lib/timeline"
import { colors, fonts } from "../theme"

type ChapterTitleProps = {
  /** Chapter number shown before the title, e.g. 1 -> "1. Search". */
  index?: number
  title: string
  subtitle?: string
}

/** Full-screen chapter card in the style of the LP videos. */
export function ChapterTitle({ index, title, subtitle }: ChapterTitleProps) {
  const frame = useCurrentFrame()
  const { width } = useVideoConfig()
  const titleIn = progress(frame, 0, 18, easeOut)
  const subIn = progress(frame, 8, 18, easeOut)
  const base = width / 1920

  return (
    <AbsoluteFill
      style={{
        background: colors.background,
        alignItems: "center",
        justifyContent: "center",
        fontFamily: fonts.ui,
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontSize: 132 * base,
          fontWeight: 800,
          letterSpacing: -3 * base,
          color: colors.title,
          opacity: titleIn,
          transform: `translateY(${(1 - titleIn) * 24 * base}px)`,
        }}
      >
        {index != null && <span>{index}. </span>}
        {title}
      </div>
      {subtitle && (
        <div
          style={{
            marginTop: 28 * base,
            fontSize: 52 * base,
            fontWeight: 700,
            color: colors.title,
            // Break lines at "\n" (EditSpec subtitles use it).
            whiteSpace: "pre-line",
            opacity: subIn,
            transform: `translateY(${(1 - subIn) * 16 * base}px)`,
          }}
        >
          {subtitle}
        </div>
      )}
      <div
        style={{
          marginTop: 48 * base,
          height: 6 * base,
          width: 120 * base * subIn,
          borderRadius: 3 * base,
          background: colors.brandGradient,
        }}
      />
    </AbsoluteFill>
  )
}
