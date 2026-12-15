import {
  Logo as BrandLogo,
  type LogoProps as BrandLogoProps,
} from "@shared/branding/react"
import { cn } from "@shared"
import { brandFont } from "@/features/branding/fonts"

type Props = Omit<BrandLogoProps, "fontFamily">

/** The shared brand logo in the brand typeface, with "Hub" by default. */
export function Logo({ hub = true, className, ...props }: Props) {
  return (
    <BrandLogo
      {...props}
      hub={hub}
      className={cn(brandFont.className, className)}
    />
  )
}
