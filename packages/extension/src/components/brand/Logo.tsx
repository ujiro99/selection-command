import type { CSSProperties } from "react"
import { MousePointer } from "lucide-react"

import { COLORS } from "@shared/branding"
import { useThemeContext } from "@/hooks/useTheme"
import { cn } from "@/lib/utils"
import { BrandMark } from "./BrandMark"

import css from "./Logo.module.css"

// Brand colors used by the stylesheet, so it never hardcodes them.
const colorVars = {
  "--logo-graphite": COLORS.graphite,
  "--logo-white": COLORS.white,
  "--logo-soft-blue": COLORS.softBlue,
} as CSSProperties

const variantClass = {
  default: css.default,
  lg: css.lg,
  xl: css.xl,
} as const

interface Props {
  variant?: keyof typeof variantClass
  className?: string
}

/**
 * The brand mark and the "Selection Command" wordmark with a pointer over
 * "Command". Ported from packages/pages (src/components/Logo.tsx); follows
 * the extension's theme instead of taking an onDark prop.
 */
export function Logo({ variant = "default", className }: Props) {
  const dark = useThemeContext() === "dark"
  return (
    <span
      className={cn(
        css.logo,
        variantClass[variant],
        dark && css.onDark,
        className,
      )}
      style={colorVars}
    >
      <BrandMark
        asset={dark ? "mark-dark" : "mark-light"}
        size="1.6em"
        className={css.mark}
        decorative
      />
      {/* The space keeps the text "Selection Command" readable for screen
          readers; flex layout drops it, so the gap sets the visual spacing. */}
      <span className={css.selection}>Selection</span>{" "}
      <span className={css.command}>
        Command
        <MousePointer className={css.pointer} />
      </span>
    </span>
  )
}
