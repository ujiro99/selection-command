import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { useFitFontSize } from "../lib/fitText"
import { easeOut, progress } from "../lib/timeline"
import { useLocaleStyle } from "../i18n/locale"
import { colors } from "../theme"
import { Logo } from "./Logo"

type EndCardProps = {
  tagline?: string
  url?: string
  /**
   * Frames of the transition into the card. The animation starts after it,
   * so that it is not hidden by the transition.
   */
  enterFrames?: number
}

/** Part of the width the logo and the tagline may use. */
const CONTENT_WIDTH = 0.9
/** Width of the Logo in em of its font size (mark, wordmark and pointer). */
const LOGO_EM_WIDTH = 12.6
/** Font size of the Logo at 1920px wide; the mark is about as tall as the
 * old logo image. */
const LOGO_FONT_SIZE = 120
/** Letter spacing of the large text, in em (scaled by the locale tracking). */
const TIGHT = -0.02

/**
 * Closing card with the logo, tagline and URL. No button: the video can't
 * be clicked, so nothing should look like it can.
 */
export function EndCard({
  tagline = "Select text. Get instant answers.",
  url = "selection-command.com",
  enterFrames = 0,
}: EndCardProps) {
  const frame = useCurrentFrame()
  const { width } = useVideoConfig()
  const base = width / 1920
  const { fontFamily, fontReady, tracking } = useLocaleStyle()
  const logoIn = progress(frame, enterFrames, 20, easeOut)
  const tagIn = progress(frame, enterFrames + 10, 20, easeOut)
  const urlIn = progress(frame, enterFrames + 20, 20, easeOut)
  const taglineSize = useFitFontSize(tagline, {
    max: 100 * base,
    withinWidth: width * CONTENT_WIDTH,
    fontWeight: 700,
    fontFamily,
    fontReady,
    letterSpacing: TIGHT * tracking,
  })

  return (
    <AbsoluteFill
      style={{
        background: colors.background,
        alignItems: "center",
        justifyContent: "center",
        fontFamily,
      }}
    >
      <div
        style={{
          marginTop: 134 * base,
          opacity: logoIn,
          transform: `scale(${0.96 + logoIn * 0.04})`,
        }}
      >
        <Logo
          fontSize={Math.min(
            LOGO_FONT_SIZE * base,
            (width * CONTENT_WIDTH) / LOGO_EM_WIDTH,
          )}
        />
      </div>
      <div
        style={{
          marginTop: 0.4 * taglineSize,
          fontSize: taglineSize,
          fontWeight: 700,
          // Break lines at "\n" (EditSpec taglines use it), never wrap.
          whiteSpace: "pre",
          color: colors.title,
          letterSpacing: TIGHT * taglineSize * tracking,
          opacity: tagIn,
          transform: `translateY(${(1 - tagIn) * 28 * base}px)`,
        }}
      >
        {tagline}
      </div>
      <div
        style={{
          marginTop: 120 * base,
          fontSize: 60 * base,
          fontWeight: 500,
          // Brand colors as in the bar of the chapter title, on the text.
          background: colors.brandGradientUrl,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          opacity: urlIn,
          transform: `translateY(${(1 - urlIn) * 14 * base}px)`,
        }}
      >
        {url}
      </div>
    </AbsoluteFill>
  )
}
