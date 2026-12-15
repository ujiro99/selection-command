import { useState, useRef, useCallback, type SyntheticEvent } from "react"

/**
 * Attribute put on a popup content while the hover background of its items
 * must not be shown. Items use it as `not-in-data-[hover-blocked]:`.
 */
const HOVER_BLOCKED_ATTR = "data-hover-blocked"

/**
 * Gates the hover background of the items inside a popup content.
 *
 * The hover background is blocked:
 * - while the content itself runs its enter / exit animation, so the items
 *   moving under a still or moving cursor do not flicker.
 * - after the animation, until the pointer actually moves over the content,
 *   so an item that just stopped under the cursor does not light up suddenly.
 *
 * The animation is tracked by the animation events of the content element
 * instead of timers, so the gate follows the real animation even when it
 * starts late (Radix starts it only after the content is positioned).
 *
 * A content unmounted in the middle of its animation may miss the end
 * event, but the next enter animation starts the gate over again.
 *
 * Spread the returned props on the content element.
 */
export function useHoverGate() {
  const [animating, setAnimating] = useState(false)
  const [moved, setMoved] = useState(false)
  // Mirrors `animating` synchronously: animation events have the default
  // priority, so a pointer move can arrive before the re-render and would
  // read a stale state value.
  const animatingRef = useRef(false)

  // Animation events bubble: ignore the ones of descendants such as icons
  // or nested popup contents.
  const isSelf = (e: SyntheticEvent) => e.target === e.currentTarget

  const onAnimationStart = useCallback((e: SyntheticEvent) => {
    if (!isSelf(e)) return
    animatingRef.current = true
    setAnimating(true)
    setMoved(false)
  }, [])

  const onAnimationEnd = useCallback((e: SyntheticEvent) => {
    if (!isSelf(e)) return
    animatingRef.current = false
    setAnimating(false)
  }, [])

  const onPointerMove = useCallback(() => {
    if (animatingRef.current) return
    setMoved(true)
  }, [])

  const blocked = animating || !moved

  return {
    [HOVER_BLOCKED_ATTR]: blocked ? "" : undefined,
    onAnimationStart,
    onAnimationEnd,
    onPointerMove,
  }
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  HOVER_BLOCKED_ATTR,
}
