import { fitText } from "@remotion/layout-utils"
import { useEffect, useState } from "react"
import { useDelayRender } from "remotion"
import { uiFontFamily, uiFontReady } from "../theme"

/*
 * Font size that keeps one line of UI-font text within a width.
 */

let uiFontLoaded = false
void uiFontReady.then(() => {
  uiFontLoaded = true
})

/** True once the UI font is loaded. Holds the render until then. */
function useUiFontReady(): boolean {
  const [ready, setReady] = useState(uiFontLoaded)
  const { delayRender, continueRender } = useDelayRender()
  useEffect(() => {
    if (ready) return
    const handle = delayRender("Loading the UI font")
    let alive = true
    void uiFontReady.then(() => {
      if (alive) setReady(true)
    })
    // Runs after the re-render with the font, or on unmount.
    return () => {
      alive = false
      continueRender(handle)
    }
  }, [ready, delayRender, continueRender])
  return ready
}

/**
 * `max`, or smaller so that each line of `text` fits in `withinWidth`.
 * Lines are split at "\n".
 */
export function useFitFontSize(
  text: string,
  {
    max,
    withinWidth,
    fontWeight,
  }: { max: number; withinWidth: number; fontWeight: number },
): number {
  const ready = useUiFontReady()
  if (!ready) return max
  const sizes = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map(
      (line) =>
        fitText({
          text: line,
          withinWidth,
          fontFamily: uiFontFamily,
          fontWeight,
        }).fontSize,
    )
  return Math.min(max, ...sizes)
}
