import type { CSSProperties } from "react"
import { MousePointer } from "lucide-react"

import { BrandMark } from "@/components/BrandMark"
import { COLORS, getAsset, type Tuning } from "@shared/branding"
import { brandFont } from "@/features/branding/fonts"

import css from "./Logo.module.css"

// Brand colors used by the stylesheet, so it never hardcodes them.
const colorVars = {
  "--logo-graphite": COLORS.graphite,
  "--logo-soft-blue": COLORS.softBlue,
} as CSSProperties

const variantClass = {
  default: css.default,
  sm: css.sm,
  lg: css.lg,
  xl: css.xl,
  "2xl": css.xxl,
} as const

export type LogoVariant = keyof typeof variantClass

/** Every size variant, smallest first. */
export const LOGO_VARIANTS: readonly LogoVariant[] = [
  "sm",
  "default",
  "lg",
  "xl",
  "2xl",
]

interface Props {
  variant?: LogoVariant
  hub?: boolean
  /** Use on dark or saturated backgrounds, with white text */
  onDark?: boolean
  /** Mark geometry; defaults to the published tuning. */
  tuning?: Tuning
  className?: string
}

/** The brand mark and the "Selection Command" wordmark with a pointer over "Command". */
export function Logo({
  variant = "default",
  hub = true,
  onDark = false,
  tuning,
  className,
}: Props) {
  const classNames = [
    brandFont.className,
    css.logo,
    variantClass[variant],
    onDark && css.onDark,
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <span className={classNames} style={colorVars}>
      <BrandMark
        asset={getAsset(onDark ? "mark-dark" : "mark-light")}
        size="1.6em"
        tuning={tuning}
        className={css.mark}
        decorative
      />
      {/* The spaces keep the text "Selection Command Hub" readable for screen
          readers and crawlers; flex layout drops them, so the gap sets the
          visual spacing. */}
      <span className={css.selection}>Selection</span>{" "}
      <span className={css.command}>
        Command
        <MousePointer className={css.pointer} />
      </span>
      {hub && (
        <>
          {" "}
          <span className={css.hub}>Hub</span>
        </>
      )}
    </span>
  )
}
