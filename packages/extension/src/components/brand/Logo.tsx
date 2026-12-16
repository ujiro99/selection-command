import { Logo as BrandLogo, type LogoVariant } from "@shared/branding/react"
import { useThemeContext } from "@/hooks/themeContext"
import { LOGO_FONT_FAMILY, registerLogoFont } from "./logoFont"

/**
 * The shared brand logo in the extension's logo font, following the
 * extension's color theme.
 */
export function Logo({ variant }: { variant?: LogoVariant }) {
  // Registered on first use, not on import: the content script bundles this
  // module for a rarely shown toast and runs on every page.
  registerLogoFont()
  const dark = useThemeContext() === "dark"
  return (
    <BrandLogo variant={variant} onDark={dark} fontFamily={LOGO_FONT_FAMILY} />
  )
}
