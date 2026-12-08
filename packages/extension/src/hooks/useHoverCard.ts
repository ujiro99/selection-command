import { useCallback, useEffect, useRef, useState } from "react"
import {
  loadHoverCard,
  resolveTargetLanguage,
  suggestsWordLookup,
  HoverCardError,
  type HoverCardErrorKind,
} from "@/services/hoverCard"
import {
  openHoverCardWindow,
  showHoverWindow,
  hideHoverWindow,
  moveHoverWindow,
} from "@/services/hoverCard/openWindow"
import {
  HOVER_CARD_WINDOW_ON_HOVER,
  HoverWindowStore,
} from "@/services/hoverCard/hoverWindow"
import { usePopupContext } from "@/hooks/usePopupContext"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import { isHoverCardCommand } from "@/lib/commandGuards"
import type { Command, HoverCardOption, SelectionCommand } from "@/types"

// Delay before revealing the card on hover; shorter delays cause false triggers.
export const HOVER_CARD_SHOW_DELAY_MS = 700
// Grace period to move the pointer from the button to the card.
export const HOVER_CARD_HIDE_DELAY_MS = 150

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

/** Whether loading again may help, e.g. after a click gave a user activation. */
export const needsLoad = (state: HoverCardState): boolean =>
  state.status === "idle" ||
  (state.status === "error" && state.kind === "needsActivation")

type Params = {
  command: Command | SelectionCommand
  selectionText: string
  /**
   * The menu item. EXPERIMENT: when given and HOVER_CARD_WINDOW_ON_HOVER is
   * on, the result is shown in a window next to it instead of the card.
   */
  anchorRef?: React.RefObject<Element>
}

/**
 * Hover interaction for HOVER_CARD commands.
 * Inert for other commands, so it can be called unconditionally.
 */
export function useHoverCard({ command, selectionText, anchorRef }: Params) {
  const hoverCardCommand = isHoverCardCommand(command) ? command : null
  const option = hoverCardCommand?.hoverCardOption ?? null
  const enabled = option != null
  const asWindow = enabled && HOVER_CARD_WINDOW_ON_HOVER && anchorRef != null

  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const { state, load: loadText, reset } = useHoverCardLoader(option)

  const showTimer = useRef<number>()
  const hideTimer = useRef<number>()

  const clearTimers = () => {
    window.clearTimeout(showTimer.current)
    window.clearTimeout(hideTimer.current)
  }

  // EXPERIMENT: whether this item showed the hover window. The service
  // worker may have closed it since (after the pointer left).
  const windowShown = useRef(false)
  const [windowOpen, setWindowOpen] = useState(false)

  const showWindow = (pin: boolean) => {
    const anchor = anchorRef?.current?.getBoundingClientRect()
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

  // Reset when the selection changes.
  useEffect(() => {
    reset()
    setOpen(false)
    setPinned(false)
    closeWindow()
  }, [selectionText, option?.provider, reset])

  useEffect(
    () => () => {
      clearTimers()
      // The menu closed.
      if (windowShown.current) hideHoverWindow(true).catch(() => {})
    },
    [],
  )

  // EXPERIMENT: keep the menu open while its window is shown. The pointer
  // leaves the page on the way to the window, and the menu closing would
  // close the window too.
  const { holdOpen } = usePopupContext()
  const commandId = hoverCardCommand?.id
  useEffect(() => {
    if (!windowOpen || commandId == null) return
    holdOpen?.(commandId, true)
    return () => holdOpen?.(commandId, false)
  }, [windowOpen, commandId, holdOpen])

  // EXPERIMENT: released when the service worker hides the window (the
  // pointer left it) or another item takes it over.
  useEffect(() => {
    if (!windowOpen || commandId == null) return
    return HoverWindowStore.subscribe((s) => {
      if (s == null || s.commandId !== commandId) {
        windowShown.current = false
        setWindowOpen(false)
      }
    })
  }, [windowOpen, commandId])

  // EXPERIMENT: the window follows the menu item, e.g. while scrolling.
  useEffect(() => {
    if (!windowOpen || hoverCardCommand == null) return
    let frame = 0
    const onMove = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const anchor = anchorRef?.current?.getBoundingClientRect()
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

  const load = () => loadText(selectionText, document.documentElement.lang)

  const show = () => {
    setOpen(true)
    if (state.status === "idle") load()
  }

  const onPointerEnter = () => {
    if (!enabled) return
    window.clearTimeout(hideTimer.current)
    if (asWindow) {
      // Shown already: cancel the pending hide.
      if (windowShown.current) {
        showWindow(pinned)
        return
      }
      showTimer.current = window.setTimeout(
        () => showWindow(false),
        HOVER_CARD_SHOW_DELAY_MS,
      )
      return
    }
    if (open) return
    showTimer.current = window.setTimeout(show, HOVER_CARD_SHOW_DELAY_MS)
  }

  const onPointerLeave = () => {
    if (!enabled) return
    window.clearTimeout(showTimer.current)
    if (pinned) return
    if (asWindow) {
      // The service worker waits for the pointer to enter the window.
      if (windowShown.current) hideHoverWindow().catch(() => {})
      return
    }
    hideTimer.current = window.setTimeout(
      () => setOpen(false),
      HOVER_CARD_HIDE_DELAY_MS,
    )
  }

  /**
   * Click pins the card and loads immediately.
   * The click is a user activation, which allows a model download.
   */
  const onClick = () => {
    if (!enabled) return
    clearTimers()
    if (asWindow) {
      setPinned(true)
      showWindow(true)
      return
    }
    setOpen(true)
    const reload = needsLoad(state)
    if (state.status === "error" && state.kind === "needsActivation") {
      reportHoverCardAction("activate")
    }
    setPinned((p) => !p || reload)
    if (reload) load()
  }

  /**
   * Load again with a click on the card, which is a user activation that
   * allows a model download.
   */
  const activate = () => {
    if (!enabled) return
    clearTimers()
    reportHoverCardAction("activate")
    setOpen(true)
    setPinned(true)
    load()
  }

  /**
   * Reopen the card as a separate window that stays open and follows
   * the selection. The window is placed where the card is.
   */
  const keep = (card: Element | null) => {
    if (!hoverCardCommand) return
    clearTimers()
    setOpen(false)
    setPinned(false)
    reportHoverCardAction("keep")

    const rect = card?.getBoundingClientRect()
    void openHoverCardWindow(hoverCardCommand, selectionText, {
      x: rect?.left ?? 0,
      y: rect?.top ?? 0,
    })
  }

  // Suggest the dictionary under a translated single word.
  const wordLookupHint =
    option != null &&
    state.status === "success" &&
    suggestsWordLookup(option, selectionText, {
      targetLanguage: resolveTargetLanguage(option),
      pageLang: document.documentElement.lang,
    })

  return {
    enabled,
    /** EXPERIMENT: the command, and whether its window opened on hover. */
    command: hoverCardCommand,
    windowOpen,
    wordLookupHint,
    open: enabled && open && state.status !== "empty",
    pinned,
    state,
    onClick,
    activate,
    keep,
    triggerProps: {
      onMouseEnter: onPointerEnter,
      onMouseLeave: onPointerLeave,
    },
    cardProps: {
      onMouseEnter: onPointerEnter,
      onMouseLeave: onPointerLeave,
    },
  }
}
