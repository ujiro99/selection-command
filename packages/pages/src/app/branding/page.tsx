import type { Metadata } from "next"

import { Gallery } from "./Gallery"

export const metadata: Metadata = {
  title: "Branding | Selection Command",
  robots: { index: false, follow: false },
}

/** Developer page for the brand assets; the same for every language. */
export default function BrandingPage() {
  return <Gallery />
}
