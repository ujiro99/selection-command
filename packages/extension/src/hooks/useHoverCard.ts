import { useCallback, useEffect, useRef, useState } from "react"
import {
  showHoverWindow,
  hideHoverWindow,
  moveHoverWindow,
  reportHoverWindowPointer,
  hoverWindowBounds,
  isNearWindow,
} from "@/services/hoverCard/openWindow"
import {
  HoverWindowStore,
  type HoverWindowState,
  type WindowBounds,
} from "@/services/hoverCard/hoverWindow"
import { usePopupContext } from "@/hooks/usePopupContext"
import { isHoverCardCommand } from "@/lib/commandGuards"
import type { Command, SelectionCommand } from "@/types"

// Delay before showing the window on hover; shorter delays cause false
// triggers.
export const HOVER_CARD_SHOW_DELAY_MS = 400

/**
 * An id unique across tabs. crypto.randomUUID exists only in secure
 * contexts, which a content script on an http: page is not.
 */
const newOwnerId = (): string =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

type Params = {
  command: Command | SelectionCommand
  selectionText: string
  /** The menu item, which the window is placed next to. */
  anchorRef: React.RefObject<Element>
}

/**
 * Hover interaction for HOVER_CARD commands: the result is shown in a window
 * next to the menu item (the hover window), which loads it by itself.
 * Inert for other commands, so it can be called unconditionally.
 *
 * - Hover: shows the window after a delay. The service worker hides it once
 *   the pointer is on neither the item nor the window: this page tells it
 *   when the pointer moves on the page again after the window. Off the
 *   page, e.g. on the window's frame while resizing it, the window stays.
 *   Coming back to the item while its window is shown only cancels the
 *   hide; another item shows its own content in the window.
 * - Click (or Enter on the item): shows it at once and pins it, so that it
 *   stays when the pointer leaves.
 * - The menu stays open while the window is shown: the pointer leaves the
 *   page on the way to the window, and the menu closing would close it.
 *
 * Whether the window is shown comes from the service worker's state only
 * (HoverWindowStore), which names the item that shows it.
 */
export function useHoverCard({ command, selectionText, anchorRef }: Params) {
  const hoverCardCommand = isHoverCardCommand(command) ? command : null
  const enabled = hoverCardCommand != null
  const [ownerId] = useState(newOwnerId)

  // The window's state, while this item shows it.
  const [shown, setShown] = useState<HoverWindowState | null>(null)
  useEffect(() => {
    if (!enabled) return
    return HoverWindowStore.subscribe((s) =>
      setShown(s?.ownerId === ownerId ? s : null),
    )
  }, [enabled, ownerId])
  const windowOpen = shown != null

  // Set from the show until the pointer leaves the item; the state may not
  // tell yet that the window is shown.
  const requested = useRef(false)
  const showTimer = useRef<number>()

  const showWindow = (pinned: boolean) => {
    const anchor = anchorRef.current?.getBoundingClientRect()
    if (hoverCardCommand == null || anchor == null) return
    requested.current = true
    showHoverWindow(hoverCardCommand, selectionText, anchor, {
      pinned,
      ownerId,
    })
      .then(() => {
        // The show reports the pointer on the item. When the pointer left
        // while the show was on its way, the leave reached the service
        // worker first: report it again so the window does not stay.
        if (!requested.current) {
          reportHoverWindowPointer("anchor", false).catch(() => {})
        }
      })
      .catch(() => {})
  }

  // Whether this item may show the window. Read through refs, so that the
  // unmount sees the latest values.
  const windowOpenRef = useRef(windowOpen)
  windowOpenRef.current = windowOpen
  const mayShow = useCallback(
    () => windowOpenRef.current || requested.current,
    [],
  )

  // Closes the window of this item, if any, e.g. when the selection changes
  // or the menu closes.
  // Only refs are read, so it is the same function for the item's lifetime.
  const closeWindow = useCallback(() => {
    window.clearTimeout(showTimer.current)
    if (!mayShow()) return
    requested.current = false
    hideHoverWindow(ownerId, "selection changed or menu closed").catch(() => {})
  }, [ownerId, mayShow])

  const provider = hoverCardCommand?.hoverCardOption?.provider
  useEffect(() => closeWindow, [selectionText, provider, closeWindow])

  // Esc on the page closes the window, pinned or not, as it closes the menu.
  useEffect(() => {
    if (!windowOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return
      window.clearTimeout(showTimer.current)
      requested.current = false
      hideHoverWindow(ownerId, "escape").catch(() => {})
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [windowOpen, ownerId])

  // Hold the menu open while the window is shown.
  const { holdOpen } = usePopupContext()
  const commandId = hoverCardCommand?.id
  useEffect(() => {
    if (!windowOpen || commandId == null) return
    holdOpen?.(commandId, true)
    return () => holdOpen?.(commandId, false)
  }, [windowOpen, commandId, holdOpen])

  // Tell the service worker the pointer is back on the page, off the window,
  // once per visit to the window: when the pointer leaves the page (for the
  // window, or anywhere), the next move on the page tells it again.
  // Moves on the item, or near the window (its resize handles, the gap on
  // the way to it), do not count.
  const boundsRef = useRef<WindowBounds | null>(null)
  boundsRef.current =
    shown?.bounds ??
    (shown && hoverCardCommand && anchorRef.current
      ? hoverWindowBounds(
          hoverCardCommand,
          anchorRef.current.getBoundingClientRect(),
        )
      : null)
  useEffect(() => {
    if (!windowOpen) return
    let told = false
    const onMove = (e: MouseEvent) => {
      if (told) return
      const anchor = anchorRef.current
      // The item is in a shadow root: the event's target is its host here.
      if (anchor && e.composedPath().includes(anchor)) return
      const bounds = boundsRef.current
      if (bounds && isNearWindow(bounds, e.screenX, e.screenY)) return
      told = true
      reportHoverWindowPointer("window", false).catch(() => {})
    }
    const onOut = (e: MouseEvent) => {
      // Left the page.
      if (e.relatedTarget == null) told = false
    }
    const options = { capture: true, passive: true } as const
    document.addEventListener("mousemove", onMove, options)
    document.addEventListener("mouseout", onOut, options)
    return () => {
      document.removeEventListener("mousemove", onMove, options)
      document.removeEventListener("mouseout", onOut, options)
    }
  }, [windowOpen, anchorRef])

  // The window follows the menu item, e.g. while scrolling.
  useEffect(() => {
    if (!windowOpen || hoverCardCommand == null) return
    let frame = 0
    const onMove = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const anchor = anchorRef.current?.getBoundingClientRect()
        if (anchor) moveHoverWindow(hoverCardCommand, anchor).catch(() => {})
      })
    }
    // The visual viewport moves on its own in a pinch zoom.
    const vv = window.visualViewport
    window.addEventListener("scroll", onMove, true)
    window.addEventListener("resize", onMove)
    vv?.addEventListener("scroll", onMove)
    vv?.addEventListener("resize", onMove)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onMove, true)
      window.removeEventListener("resize", onMove)
      vv?.removeEventListener("scroll", onMove)
      vv?.removeEventListener("resize", onMove)
    }
  }, [windowOpen, hoverCardCommand, anchorRef])

  const onPointerEnter = () => {
    if (!enabled) return
    if (windowOpen) {
      // Shown already for this item: only cancel the hide. The window keeps
      // its content and place, and the page keeps the focus.
      requested.current = true
      reportHoverWindowPointer("anchor", true).catch(() => {})
      return
    }
    showTimer.current = window.setTimeout(
      () => showWindow(false),
      HOVER_CARD_SHOW_DELAY_MS,
    )
  }

  const onPointerLeave = (e: React.MouseEvent) => {
    if (!enabled) return
    window.clearTimeout(showTimer.current)
    if (!mayShow()) return
    requested.current = false
    // The service worker waits for the pointer to enter the window.
    reportHoverWindowPointer("anchor", false).catch(() => {})
    // The window shown over the item, under the pointer, takes it from the
    // page: the pointer is on the window, which reports it only once the
    // pointer moves there.
    const bounds = boundsRef.current
    if (bounds && isNearWindow(bounds, e.screenX, e.screenY, 0)) {
      reportHoverWindowPointer("window", true).catch(() => {})
    }
  }

  const onClick = () => {
    if (!enabled) return
    window.clearTimeout(showTimer.current)
    showWindow(true)
  }

  return {
    enabled,
    windowOpen,
    onClick,
    triggerProps: {
      onMouseEnter: onPointerEnter,
      onMouseLeave: onPointerLeave,
    },
  }
}
