import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { useFitFontSize } from "../lib/fitText"
import { easeOut, progress, sec } from "../lib/timeline"
import { useLocaleStyle } from "../i18n/locale"
import { colors } from "../theme"

type ChapterTitleProps = {
  /** Chapter number shown before the title, e.g. 1 -> "1. Search". */
  index?: number
  title: string
  subtitle?: string
  /**
   * Frames of the transition into the card. The subtitle and the bar start
   * after it, so that their animation is not hidden by the transition.
   */
  enterFrames?: number
}

/** Part of the width the text may use. */
const TEXT_WIDTH = 0.9
/** Letter spacing of the large text, in em (scaled by the locale tracking). */
const TIGHT = -0.02
/** Pause after the transition before the subtitle and the bar, in seconds. */
const SUB_DELAY = 0.2

/**
 * Full-screen chapter card in the style of the LP videos. The text is large
 * enough to read at half the output size, and shrinks to fit the width.
 */
export function ChapterTitle({
  index,
  title,
  subtitle,
  enterFrames = 0,
}: ChapterTitleProps) {
  const frame = useCurrentFrame()
  const { width, fps } = useVideoConfig()
  const titleIn = progress(frame, 0, 18, easeOut)
  // The title animates during the transition; the rest waits for its end
  // and a short pause after it.
  const subStart = Math.max(enterFrames + sec(SUB_DELAY, fps), 8)
  const subIn = progress(frame, subStart, 18, easeOut)
  const base = width / 1920
  const { fontFamily, fontReady, tracking } = useLocaleStyle()
  const withinWidth = width * TEXT_WIDTH
  const titleText = `${index != null ? `${index}. ` : ""}${title}`
  const titleSize = useFitFontSize(titleText, {
    max: 200 * base,
    withinWidth,
    fontWeight: 800,
    fontFamily,
    fontReady,
    letterSpacing: TIGHT * tracking,
  })
  const subtitleSize = useFitFontSize(subtitle ?? "", {
    max: 100 * base,
    withinWidth,
    fontWeight: 700,
    fontFamily,
    fontReady,
  })

  return (
    <AbsoluteFill
      style={{
        background: colors.background,
        alignItems: "center",
        justifyContent: "center",
        fontFamily,
        textAlign: "center",
      }}
    >
      <div
        style={{
          marginTop: 0.8 * subtitleSize,
          fontSize: titleSize,
          fontWeight: 800,
          lineHeight: 1.1,
          letterSpacing: TIGHT * titleSize * tracking,
          whiteSpace: "nowrap",
          color: colors.title,
          opacity: titleIn,
          transform: `translateY(${(1 - titleIn) * 48 * base}px)`,
        }}
      >
        {titleText}
      </div>
      {subtitle && (
        <div
          style={{
            marginTop: 0.8 * subtitleSize,
            fontSize: subtitleSize,
            fontWeight: 700,
            lineHeight: 1.25,
            color: colors.title,
            // Break lines at "\n" (EditSpec subtitles use it).
            whiteSpace: "pre",
            opacity: subIn,
            transform: `translateY(${(1 - subIn) * 32 * base}px)`,
          }}
        >
          {subtitle}
        </div>
      )}
      <div
        style={{
          marginTop: 96 * base,
          height: 12 * base,
          width: 240 * base * subIn,
          borderRadius: 6 * base,
          background: colors.brandGradient,
        }}
      />
    </AbsoluteFill>
  )
}
