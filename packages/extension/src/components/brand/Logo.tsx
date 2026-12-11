import { Logo as BrandLogo, type LogoVariant } from "@shared/branding/react"
import { useThemeContext } from "@/hooks/useTheme"
import { LOGO_FONT_FAMILY, registerLogoFont } from "./logoFont"

registerLogoFont()

interface Props {
  variant?: LogoVariant
  /** Draw the brand mark before the wordmark (default true). */
  mark?: boolean
  className?: string
}

/**
 * The shared brand logo in the extension's logo font, following the
 * extension's color theme.
 */
export function Logo({ variant = "default", mark = true, className }: Props) {
  const dark = useThemeContext() === "dark"
  return (
    <BrandLogo
      variant={variant}
      mark={mark}
      onDark={dark}
      fontFamily={LOGO_FONT_FAMILY}
      {...(className ? { className } : {})}
    />
  )
}
