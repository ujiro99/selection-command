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
import type { Command, HoverCardOption, SelectionCommand } from "@/types"

// Delay before showing the window on hover; shorter delays cause false
// triggers.
export const HOVER_CARD_SHOW_DELAY_MS = 400

export type HoverCardState =
  | { status: "idle" }
  | { status: "loading"; progress?: number }
  | { status: "success"; content: React.ReactNode }
  | { status: "empty" }
  | {
      status: "error"
      kind: HoverCardErrorKind
      /** The pair whose language pack a click downloads, when known. */
      languages?: { source: string; target: string }
      /** The source language, when known, e.g. one that is not supported. */
      sourceLanguage?: string
    }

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
        if (!(e instanceof HoverCardError)) {
          setState({ status: "error", kind: "failed" })
          return
        }
        const { kind, sourceLanguage, targetLanguage } = e
        setState({
          status: "error",
          kind,
          sourceLanguage,
          languages:
            sourceLanguage && targetLanguage
              ? { source: sourceLanguage, target: targetLanguage }
              : undefined,
        })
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
  const enabled = hoverCardCommand?.hoverCardOption != null
  const [ownerId] = useState(() => crypto.randomUUID())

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
    }).catch(() => {})
  }

  // Whether this item may show the window. Read through refs, so that the
  // unmount sees the latest values.
  const windowOpenRef = useRef(windowOpen)
  windowOpenRef.current = windowOpen
  const mayShow = () => windowOpenRef.current || requested.current

  // Closes the window of this item, if any, e.g. when the selection changes
  // or the menu closes.
  // Only refs are read, so it is the same function for the item's lifetime.
  const closeWindow = useCallback(() => {
    window.clearTimeout(showTimer.current)
    if (!windowOpenRef.current && !requested.current) return
    requested.current = false
    hideHoverWindow(ownerId, "selection changed or menu closed").catch(() => {})
  }, [ownerId])

  const provider = hoverCardCommand?.hoverCardOption?.provider
  useEffect(() => closeWindow, [selectionText, provider, closeWindow])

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

  const onPointerLeave = () => {
    if (!enabled) return
    window.clearTimeout(showTimer.current)
    if (!mayShow()) return
    requested.current = false
    // The service worker waits for the pointer to enter the window.
    reportHoverWindowPointer("anchor", false).catch(() => {})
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
