import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { LocaleSelector } from "@/components/LocaleSelector"
import { isSupportedLang } from "@/features/locale"

import { Gallery } from "./Gallery"

type Props = {
  params: Promise<{ lang: string }>
}

export const metadata: Metadata = {
  title: "Branding | Selection Command",
  robots: { index: false, follow: false },
}

export default async function BrandingPage({ params }: Props) {
  const { lang } = await params
  if (!isSupportedLang(lang)) notFound()
  return (
    <>
      <Gallery />
      <LocaleSelector />
    </>
  )
}
