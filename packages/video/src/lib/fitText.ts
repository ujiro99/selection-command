import { fitText } from "@remotion/layout-utils"
import { useEffect, useState } from "react"
import { useDelayRender } from "remotion"
import { uiFontFamily, uiFontReady } from "../theme"

/*
 * Font size that keeps one line of text within a width.
 */

/** Font readiness promises that have resolved. */
const loaded = new WeakSet<Promise<void>>()

/** True once `fontReady` resolves. Holds the render until then. */
function useFontReady(fontReady: Promise<void>): boolean {
  // Derived from the promise itself, so that a new promise (e.g. more CJK
  // chunks requested after the props changed) is waited for again.
  const ready = loaded.has(fontReady)
  const [, setLoadCount] = useState(0)
  const { delayRender, continueRender } = useDelayRender()
  useEffect(() => {
    if (ready) return
    const handle = delayRender("Loading the font to measure text")
    let alive = true
    void fontReady.then(() => {
      loaded.add(fontReady)
      // Re-render to measure with the loaded font.
      if (alive) setLoadCount((n) => n + 1)
    })
    // Runs after the re-render with the font, or on unmount.
    return () => {
      alive = false
      continueRender(handle)
    }
  }, [ready, fontReady, delayRender, continueRender])
  return ready
}

/**
 * `max`, or smaller so that each line of `text` fits in `withinWidth`.
 * Lines are split at "\n". Measures with the UI font unless `fontFamily`
 * (a font stack) and `fontReady` (resolves when its fonts are loaded) are
 * given, e.g. from useLocaleStyle() for CJK text. `letterSpacing` (in em)
 * must match the rendered text.
 */
export function useFitFontSize(
  text: string,
  {
    max,
    withinWidth,
    fontWeight,
    fontFamily = uiFontFamily,
    fontReady = uiFontReady,
    letterSpacing = 0,
  }: {
    max: number
    withinWidth: number
    fontWeight: number
    fontFamily?: string
    fontReady?: Promise<void>
    letterSpacing?: number
  },
): number {
  const ready = useFontReady(fontReady)
  if (!ready) return max
  const sizes = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map(
      (line) =>
        fitText({
          text: line,
          withinWidth,
          fontFamily,
          fontWeight,
          letterSpacing: `${letterSpacing}em`,
        }).fontSize,
    )
  return Math.min(max, ...sizes)
}
