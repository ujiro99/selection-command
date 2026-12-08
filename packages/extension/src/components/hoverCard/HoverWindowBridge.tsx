import { useEffect, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { hoverWindowGapRect } from "@/services/hoverCard/openWindow"
import type { HoverCardCommand } from "@/types"

type Props = {
  anchorRef: RefObject<Element>
  command: HoverCardCommand
}

/**
 * EXPERIMENT: invisible area over the gap between the menu item and the
 * window opened on hover, like HoverArea for submenus. Rendered as a child
 * of the item, so that React treats the pointer on it as still on the item
 * and does not start hiding the window on the way to it.
 */
export function HoverWindowBridge({ anchorRef, command }: Props) {
  const [rect, setRect] = useState<ReturnType<
    typeof hoverWindowGapRect
  > | null>(null)
  const anchor = anchorRef.current

  useEffect(() => {
    if (!anchor) return
    const measure = () =>
      setRect(hoverWindowGapRect(anchor.getBoundingClientRect(), command))
    measure()
    // The area is fixed to the viewport, so follow the item on scroll,
    // once a frame.
    let frame = 0
    const update = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }
    const options = { capture: true, passive: true } as const
    window.addEventListener("scroll", update, options)
    window.addEventListener("resize", update)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("scroll", update, options)
      window.removeEventListener("resize", update)
    }
  }, [anchor, command])

  if (!anchor || !rect) return null
  // In the shadow root, to share the style scope with the menu.
  const root = anchor.getRootNode()
  const container = root instanceof ShadowRoot ? root : document.body
  return createPortal(
    <div
      aria-hidden
      style={{
        position: "fixed",
        ...rect,
        zIndex: 2147483647,
        pointerEvents: "auto",
      }}
    />,
    container,
  )
}
