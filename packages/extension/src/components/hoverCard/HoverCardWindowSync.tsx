import { useEffect, useState } from "react"
import { useSelectContext } from "@/hooks/useSelectContext"
import { logHoverCard } from "@/services/hoverCard/log"
import {
  HoverCardWindowStore,
  type HoverCardWindowState,
} from "@/services/hoverCard/window"
import { readSelection } from "@/services/hoverCard/selectionBlocks"
import type { HoverCardProviderId } from "@/types"

// Coalesce the selectionchange events fired while dragging.
const SYNC_DELAY_MS = 100

/**
 * Sends the selection on this page to the hover card window while it is open.
 * Renders nothing.
 */
export function HoverCardWindowSync() {
  const { selectionText, target } = useSelectContext()
  const [windowOpen, setWindowOpen] = useState(false)
  // The provider of the open window, which tells what to read on the page.
  const [provider, setProvider] = useState<HoverCardProviderId>()

  useEffect(() => {
    let alive = true
    HoverCardWindowStore.get()
      .then((s) => {
        if (!alive) return
        setWindowOpen(s != null)
        setProvider(s?.option.provider)
      })
      .catch(() => {})
    const unsubscribe = HoverCardWindowStore.subscribe(
      (s: HoverCardWindowState | null) => {
        logHoverCard("window state changed:", s != null)
        setWindowOpen(s != null)
        setProvider(s?.option.provider)
      },
    )
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!windowOpen) return
    const text = selectionText.trim()
    // Keep the last input when the selection is cleared.
    if (!text) return
    const timer = window.setTimeout(() => {
      // Every tab and frame keeps its last selection. Only the focused
      // document sends it, so that background tabs do not overwrite the
      // input when the window opens.
      if (!document.hasFocus()) return
      logHoverCard("sync selection to window:", text.slice(0, 60))
      HoverCardWindowStore.updateSelection(readSelection(text, provider)).catch(
        (e) => console.error("Failed to update the hover card window", e),
      )
    }, SYNC_DELAY_MS)
    return () => window.clearTimeout(timer)
    // The same text in another element has other styles to show.
  }, [windowOpen, selectionText, provider, target])

  return null
}
