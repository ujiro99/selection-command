import { useCallback, useEffect, useRef, useState } from "react"
import {
  loadHoverCard,
  resolveTargetLanguage,
  HoverCardError,
  type HoverCardErrorKind,
} from "@/services/hoverCard"
import {
  showHoverWindow,
  hideHoverWindow,
  moveHoverWindow,
} from "@/services/hoverCard/openWindow"
import { HoverWindowStore } from "@/services/hoverCard/hoverWindow"
import { usePopupContext } from "@/hooks/usePopupContext"
import { isHoverCardCommand } from "@/lib/commandGuards"
import type { Command, HoverCardOption, SelectionCommand } from "@/types"

// Delay before showing the window on hover; shorter delays cause false
// triggers.
export const HOVER_CARD_SHOW_DELAY_MS = 700

export type HoverCardState =
  | { status: "idle" }
  | { status: "loading"; progress?: number }
  | { status: "success"; content: React.ReactNode }
  | { status: "empty" }
  | { status: "error"; kind: HoverCardErrorKind }

/**
 * Runs a hover card provider and tracks its state.
 * Starting a new load cancels the previous one.
 */
export function useHoverCardLoader(option: HoverCardOption | null) {
  const [state, setState] = useState<HoverCardState>({ status: "idle" })
  const controller = useRef<AbortController>()

  useEffect(() => () => controller.current?.abort(), [])

  const reset = useCallback(() => {
    controller.current?.abort()
    setState({ status: "idle" })
  }, [])

  // Depend on the values, as the option object is recreated on every read.
  const provider = option?.provider
  const targetLanguage = option?.targetLanguage
  const wordLookup = option?.wordLookup

  const load = useCallback(
    async (text: string, pageLang?: string) => {
      if (!provider) return
      const opt: HoverCardOption = { provider, targetLanguage, wordLookup }
      controller.current?.abort()
      const ac = new AbortController()
      controller.current = ac

      setState({ status: "loading" })
      try {
        const content = await loadHoverCard(opt, text, {
          signal: ac.signal,
          ctx: {
            targetLanguage: resolveTargetLanguage(opt),
            pageLang,
            onProgress: (progress) => {
              if (!ac.signal.aborted) setState({ status: "loading", progress })
            },
          },
        })
        if (ac.signal.aborted) return
        setState(
          content == null
            ? { status: "empty" }
            : { status: "success", content },
        )
      } catch (e) {
        if (ac.signal.aborted) return
        const kind = e instanceof HoverCardError ? e.kind : "failed"
        setState({ status: "error", kind })
      }
    },
    [provider, targetLanguage, wordLookup],
  )

  return { state, load, reset }
}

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
 * - Hover: shows the window after a delay; it hides once the pointer has
 *   left both the item and the window (see hoverWindowService).
 * - Click (or Enter on the item): shows it at once and pins it, so that it
 *   stays when the pointer leaves.
 * - The menu stays open while the window is shown: the pointer leaves the
 *   page on the way to the window, and the menu closing would close it.
 */
export function useHoverCard({ command, selectionText, anchorRef }: Params) {
  const hoverCardCommand = isHoverCardCommand(command) ? command : null
  const enabled = hoverCardCommand?.hoverCardOption != null

  const [pinned, setPinned] = useState(false)
  const showTimer = useRef<number>()

  // Whether this item showed the window. The service worker may have
  // hidden it since (after the pointer left).
  const windowShown = useRef(false)
  const [windowOpen, setWindowOpen] = useState(false)

  const showWindow = (pin: boolean) => {
    const anchor = anchorRef.current?.getBoundingClientRect()
    if (hoverCardCommand == null || anchor == null) return
    windowShown.current = true
    setWindowOpen(true)
    showHoverWindow(hoverCardCommand, selectionText, anchor, pin).catch(
      () => {},
    )
  }

  const closeWindow = () => {
    if (!windowShown.current) return
    windowShown.current = false
    setWindowOpen(false)
    hideHoverWindow(true).catch(() => {})
  }

  // Close when the selection changes.
  const provider = hoverCardCommand?.hoverCardOption?.provider
  useEffect(() => {
    window.clearTimeout(showTimer.current)
    setPinned(false)
    closeWindow()
  }, [selectionText, provider])

  useEffect(
    () => () => {
      window.clearTimeout(showTimer.current)
      // The menu closed.
      if (windowShown.current) hideHoverWindow(true).catch(() => {})
    },
    [],
  )

  // Hold the menu open while the window is shown. Released when the service
  // worker hides the window (the pointer left it) or another item takes it
  // over.
  const { holdOpen } = usePopupContext()
  const commandId = hoverCardCommand?.id
  useEffect(() => {
    if (!windowOpen || commandId == null) return
    holdOpen?.(commandId, true)
    const unsubscribe = HoverWindowStore.subscribe((s) => {
      if (s == null || s.commandId !== commandId) {
        windowShown.current = false
        setWindowOpen(false)
      }
    })
    return () => {
      unsubscribe()
      holdOpen?.(commandId, false)
    }
  }, [windowOpen, commandId, holdOpen])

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
    window.addEventListener("scroll", onMove, true)
    window.addEventListener("resize", onMove)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onMove, true)
      window.removeEventListener("resize", onMove)
    }
  }, [windowOpen, hoverCardCommand, anchorRef])

  const onPointerEnter = () => {
    if (!enabled) return
    // Shown already: cancel the pending hide.
    if (windowShown.current) {
      showWindow(pinned)
      return
    }
    showTimer.current = window.setTimeout(
      () => showWindow(false),
      HOVER_CARD_SHOW_DELAY_MS,
    )
  }

  const onPointerLeave = () => {
    if (!enabled) return
    window.clearTimeout(showTimer.current)
    if (pinned) return
    // The service worker waits for the pointer to enter the window.
    if (windowShown.current) hideHoverWindow().catch(() => {})
  }

  const onClick = () => {
    if (!enabled) return
    window.clearTimeout(showTimer.current)
    setPinned(true)
    showWindow(true)
  }

  return {
    enabled,
    command: hoverCardCommand,
    windowOpen,
    onClick,
    triggerProps: {
      onMouseEnter: onPointerEnter,
      onMouseLeave: onPointerLeave,
    },
  }
}
