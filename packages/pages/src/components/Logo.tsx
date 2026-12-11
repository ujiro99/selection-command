import {
  Logo as BrandLogo,
  type LogoProps as BrandLogoProps,
} from "@shared/branding/react"
import { brandFont } from "@/features/branding/fonts"

export { LOGO_VARIANTS, type LogoVariant } from "@shared/branding/react"

type Props = Omit<BrandLogoProps, "fontFamily">

/** The shared brand logo in the brand typeface, with "Hub" by default. */
export function Logo({ hub = true, className, ...props }: Props) {
  return (
    <BrandLogo
      {...props}
      hub={hub}
      className={
        className ? `${brandFont.className} ${className}` : brandFont.className
      }
    />
  )
}
