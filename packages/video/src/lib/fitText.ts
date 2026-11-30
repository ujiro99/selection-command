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
  const [ready, setReady] = useState(() => loaded.has(fontReady))
  const { delayRender, continueRender } = useDelayRender()
  useEffect(() => {
    if (ready) return
    const handle = delayRender("Loading the font to measure text")
    let alive = true
    void fontReady.then(() => {
      loaded.add(fontReady)
      if (alive) setReady(true)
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
 * given, e.g. from useLocaleStyle() for CJK text.
 */
export function useFitFontSize(
  text: string,
  {
    max,
    withinWidth,
    fontWeight,
    fontFamily = uiFontFamily,
    fontReady = uiFontReady,
  }: {
    max: number
    withinWidth: number
    fontWeight: number
    fontFamily?: string
    fontReady?: Promise<void>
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
        }).fontSize,
    )
  return Math.min(max, ...sizes)
}
