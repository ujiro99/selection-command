import {
  AbsoluteFill,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion"
import { easeOut, progress } from "../lib/timeline"
import { colors, fonts } from "../theme"

type EndCardProps = {
  tagline?: string
  cta?: string
  url?: string
}

/** Closing card with the logo, tagline and call to action. */
export function EndCard({
  tagline = "Select text. Get instant answers.",
  cta = "Add to Chrome — it's free",
  url = "selection-command.com",
}: EndCardProps) {
  const frame = useCurrentFrame()
  const { width } = useVideoConfig()
  const base = width / 1920
  const logoIn = progress(frame, 0, 20, easeOut)
  const tagIn = progress(frame, 10, 20, easeOut)
  const ctaIn = progress(frame, 20, 20, easeOut)

  return (
    <AbsoluteFill
      style={{
        background: colors.background,
        alignItems: "center",
        justifyContent: "center",
        fontFamily: fonts.ui,
      }}
    >
      <Img
        src={staticFile("SelectionCommandLogo.png")}
        style={{
          width: 1000 * base,
          opacity: logoIn,
          transform: `scale(${0.96 + logoIn * 0.04})`,
        }}
      />
      <div
        style={{
          marginTop: 56 * base,
          fontSize: 56 * base,
          fontWeight: 700,
          color: colors.title,
          letterSpacing: -1 * base,
          opacity: tagIn,
          transform: `translateY(${(1 - tagIn) * 14 * base}px)`,
        }}
      >
        {tagline}
      </div>
      <div
        style={{
          marginTop: 48 * base,
          display: "flex",
          alignItems: "center",
          gap: 28 * base,
          opacity: ctaIn,
          transform: `translateY(${(1 - ctaIn) * 14 * base}px)`,
        }}
      >
        <div
          style={{
            padding: `${18 * base}px ${40 * base}px`,
            borderRadius: 999,
            background: colors.brandGradient,
            color: "#fff",
            fontSize: 34 * base,
            fontWeight: 700,
            boxShadow: "0 12px 30px rgba(63, 81, 181, 0.3)",
          }}
        >
          {cta}
        </div>
        <div
          style={{
            fontSize: 30 * base,
            fontWeight: 500,
            color: colors.textMuted,
          }}
        >
          {url}
        </div>
      </div>
    </AbsoluteFill>
  )
}
