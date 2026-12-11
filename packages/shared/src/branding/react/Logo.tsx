import type { CSSProperties, ReactElement } from "react"

import { COLORS, type Tuning } from "../assets"
import { BrandMark } from "./BrandMark"

export type LogoVariant = "sm" | "default" | "lg" | "xl" | "2xl"

/** Every size variant, smallest first. */
export const LOGO_VARIANTS: readonly LogoVariant[] = [
  "sm",
  "default",
  "lg",
  "xl",
  "2xl",
]

interface VariantMetrics {
  /** Font size in px. */
  fontSize: number
  /** Line height in px at fontSize. */
  lineHeight: number
  /** Pointer placement against the "Command" box. */
  pointer: { top: string; right: string; size: string }
}

/**
 * Size of each variant. The pointer offsets use ch and ex, so they follow the
 * font's own metrics: the font must contain "0" (see the extension's
 * fonts/README.md).
 */
export const LOGO_VARIANT_METRICS: Readonly<
  Record<LogoVariant, VariantMetrics>
> = {
  sm: {
    fontSize: 14,
    lineHeight: 20,
    pointer: { top: "2ex", right: "-1ch", size: "0.9em" },
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    pointer: { top: "2ex", right: "-1ch", size: "0.9em" },
  },
  lg: {
    fontSize: 24,
    lineHeight: 32,
    pointer: { top: "1.8ex", right: "-0.85ch", size: "0.8em" },
  },
  xl: {
    fontSize: 36,
    lineHeight: 44,
    pointer: { top: "1.7ex", right: "-0.7ch", size: "0.75em" },
  },
  "2xl": {
    fontSize: 48,
    lineHeight: 56,
    pointer: { top: "1.7ex", right: "-0.6ch", size: "0.7em" },
  },
}

/** Paths of the Lucide "mouse-pointer" icon (ISC license). */
const POINTER_PATHS = [
  "M12.586 12.586 19 19",
  "M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z",
]

export interface LogoProps {
  variant?: LogoVariant
  /**
   * Font size in px, overriding the variant's. The line height and the
   * pointer keep the variant's proportions.
   */
  fontSize?: number
  /** Append "Hub" in a light weight. The font must include weight 300. */
  hub?: boolean
  /**
   * Draw the brand mark before the wordmark. Turn it off where the mark is
   * already shown next to the logo, e.g. in a title beside the icon.
   */
  mark?: boolean
  /** Use on dark or saturated backgrounds, with white text. */
  onDark?: boolean
  /** Mark geometry; defaults to the published tuning. */
  tuning?: Tuning
  /** The brand typeface (DM Sans), loaded by each package its own way. */
  fontFamily?: string
  className?: string
  style?: CSSProperties
}

/**
 * The brand mark and the "Selection Command" wordmark with a pointer over
 * "Command". Inline styles only, so pages (Next.js), the extension (Vite) and
 * the videos (Remotion) render the same markup without a shared stylesheet.
 */
export function Logo({
  variant = "default",
  fontSize,
  hub = false,
  mark = true,
  onDark = false,
  tuning,
  fontFamily,
  className,
  style,
}: LogoProps): ReactElement {
  const metrics = LOGO_VARIANT_METRICS[variant]
  const size = fontSize ?? metrics.fontSize
  const { pointer } = metrics
  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.4ch",
        fontFamily,
        fontSize: size,
        lineHeight: metrics.lineHeight / metrics.fontSize,
        fontWeight: 600,
        whiteSpace: "nowrap",
        color: onDark ? COLORS.white : COLORS.graphite,
        ...style,
      }}
    >
      {mark && (
        <BrandMark
          asset={onDark ? "mark-dark" : "mark-light"}
          size="1.6em"
          {...(tuning ? { tuning } : {})}
          style={{ flexShrink: 0, marginRight: "0.04em" }}
          decorative
        />
      )}
      {/* The spaces keep the text "Selection Command Hub" readable for screen
          readers and crawlers; flex layout drops them, so the gap sets the
          visual spacing. */}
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
        {/* Stroked in the text color; the dark fill keeps the outline visible
            on dark backgrounds. */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill={onDark ? COLORS.graphite : COLORS.white}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          style={{
            position: "absolute",
            top: pointer.top,
            right: pointer.right,
            width: pointer.size,
            height: pointer.size,
          }}
        >
          {POINTER_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      </span>
      {hub && (
        <>
          {" "}
          <span style={{ marginLeft: "0.1ch", fontWeight: 300 }}>Hub</span>
        </>
      )}
    </span>
  )
}
