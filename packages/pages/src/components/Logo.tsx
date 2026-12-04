import type { CSSProperties } from "react"
import { DM_Sans } from "next/font/google"
import { MousePointer } from "lucide-react"

import { BrandMark } from "@/components/BrandMark"
import { COLORS, getAsset, type Tuning } from "@/features/branding/assets"

import css from "./Logo.module.css"

// 600 for "Selection Command", 300 for the lighter "Hub".
const logoFont = DM_Sans({
  subsets: ["latin"],
  weight: ["300", "600"],
})

// Brand colors used by the stylesheet, so it never hardcodes them.
const colorVars = { "--logo-graphite": COLORS.graphite } as CSSProperties

const variantClass = {
  default: css.default,
  sm: css.sm,
  lg: css.lg,
  xl: css.xl,
  "2xl": css.xxl,
} as const

type Variant = keyof typeof variantClass

interface Props {
  variant?: Variant
  hub?: boolean
  /** Use on dark or saturated backgrounds, with white text */
  onDark?: boolean
  /** Show the brand mark before the name; turn off beside another icon. */
  mark?: boolean
  /** Mark geometry; defaults to the published tuning. */
  tuning?: Tuning
  className?: string
}

/** The brand mark and the "Selection Command" wordmark with a pointer over "Command". */
export function Logo({
  variant = "default",
  hub = true,
  onDark = false,
  mark = true,
  tuning,
  className,
}: Props) {
  const classNames = [
    logoFont.className,
    css.logo,
    variantClass[variant],
    onDark && css.onDark,
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <span className={classNames} style={colorVars}>
      {mark && (
        <BrandMark
          asset={getAsset(onDark ? "mark-dark" : "mark-light")}
          size="1.6em"
          tuning={tuning}
          className={css.mark}
          decorative
        />
      )}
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
