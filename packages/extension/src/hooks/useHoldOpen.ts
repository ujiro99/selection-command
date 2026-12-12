import { useCallback, useState } from "react"

/**
 * Keys of what keeps the popup open as if hovered, e.g. the hover window of
 * a menu item while the pointer is on its way to the window.
 * Each key is held once, so a window handed from one item to another
 * (the new item holds before the old one releases) keeps the popup open.
 */
export function useHoldOpen() {
  const [holds, setHolds] = useState<ReadonlySet<string>>(new Set())

  const holdOpen = useCallback((key: string, hold: boolean) => {
    setHolds((prev) => {
      if (prev.has(key) === hold) return prev
      const next = new Set(prev)
      if (hold) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  return { held: holds.size > 0, holdOpen }
}
