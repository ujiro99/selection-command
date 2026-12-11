import { Logo as BrandLogo } from "@shared/branding/react"
import { uiFontFamily } from "../theme"

type LogoProps = {
  /** Font size of the wordmark in px; everything else scales with it. */
  fontSize: number
  /** Use on dark backgrounds, with white text. */
  onDark?: boolean
}

/**
 * The shared brand logo (2xl proportions) in the brand typeface, whatever
 * the locale.
 */
export function Logo({ fontSize, onDark = false }: LogoProps) {
  return (
    <BrandLogo
      variant="2xl"
      fontSize={fontSize}
      onDark={onDark}
      fontFamily={uiFontFamily}
    />
  )
}
