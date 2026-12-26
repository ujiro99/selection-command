import { useCallback, useEffect, useRef, useState } from "react"

/** How long a button tells the result of the copy. */
const RESULT_MS = 1500

export type CopyState = "idle" | "copied" | "failed"

/**
 * Copies a text on a click of a button, and tells the result for a while,
 * for the button to show it.
 */
export function useCopy() {
  const [state, setState] = useState<CopyState>("idle")
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = useCallback(
    async (e: React.MouseEvent<HTMLElement>, text: string) => {
      // The clipboard of the window the button is in: in Picture-in-Picture,
      // the window of this script has no focus and may not write.
      const view = e.currentTarget.ownerDocument.defaultView ?? window
      let result: CopyState = "copied"
      try {
        await view.navigator.clipboard.writeText(text)
      } catch (err) {
        console.error("Failed to copy", err)
        result = "failed"
      }
      setState(result)
      // Another click restarts the timer.
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setState("idle"), RESULT_MS)
    },
    [],
  )

  return { state, copy }
}
