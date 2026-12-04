import { COLORS, getAsset } from "@shared/branding"
import { uiFontFamily } from "../theme"
import { BrandMark } from "./BrandMark"

type LogoProps = {
  /** Font size of the wordmark in px; everything else scales with it. */
  fontSize: number
  /** Use on dark backgrounds, with white text. */
  onDark?: boolean
}

/** Paths of the Lucide "mouse-pointer" icon (ISC), as in the pages Logo. */
const POINTER_PATHS = [
  "M12.586 12.586 19 19",
  "M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z",
]

/**
 * The brand mark and the "Selection Command" wordmark with a pointer over
 * "Command". Mirrors packages/pages/src/components/Logo.tsx (2xl variant)
 * with inline styles, in the brand typeface whatever the locale.
 */
export function Logo({ fontSize, onDark = false }: LogoProps) {
  const color = onDark ? COLORS.white : COLORS.graphite
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.4ch",
        fontFamily: uiFontFamily,
        fontSize,
        lineHeight: 1.17,
        fontWeight: 600,
        whiteSpace: "nowrap",
        color,
      }}
    >
      <BrandMark
        asset={getAsset(onDark ? "mark-dark" : "mark-light")}
        size="1.6em"
        style={{ flexShrink: 0, marginRight: "0.1em" }}
      />
      <span style={{ letterSpacing: "-0.025em" }}>Selection</span>{" "}
      <span
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          padding: "0 0.34ch",
          borderRadius: "0.4ch",
          background: onDark
            ? "rgb(255 255 255 / 0.22)"
            : `color-mix(in srgb, ${COLORS.softBlue} 35%, transparent)`,
        }}
      >
        Command
        <svg
          viewBox="0 0 24 24"
          fill={onDark ? COLORS.graphite : COLORS.white}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          style={{
            position: "absolute",
            top: "1.7ex",
            right: "-0.7ch",
            width: "0.7em",
            height: "0.7em",
          }}
        >
          {POINTER_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      </span>
    </span>
  )
}
