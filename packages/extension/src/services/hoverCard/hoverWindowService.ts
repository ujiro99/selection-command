import { closeWindow, windowExists } from "@/services/chrome"
import {
  HOVER_CARD_WINDOW_PATH,
  HOVER_CARD_WINDOW_WIDTH,
  HOVER_CARD_WINDOW_HEIGHT,
  HoverCardWindowStore,
} from "./window"
import {
  HOVER_WINDOW_HIDE_DELAY_MS,
  HOVER_WINDOW_MODE_PARAM,
  HOVER_WINDOW_MODE_HOVER,
  HoverWindowStore,
  type HoverWindowPointerTarget,
  type HoverWindowState,
  type MoveHoverWindowProps,
  type ShowHoverWindowProps,
} from "./hoverWindow"
import { createStoredWindow, placeWithinScreen } from "./storedWindow"

/*
 * Service worker side of the window opened on hover.
 * Only one such window exists; a hover on another item reuses it.
 * The window opens focused: an inactive window (focused: false) is placed
 * behind the browser window on macOS, and extensions cannot keep a window
 * on top otherwise. The page loses the focus, but keeps the selection, and
 * the menu stays open while the window is shown (holdOpen).
 *
 * The window hides once the pointer has left both the menu item and the
 * window for a grace period, unless it is pinned. The two report
 * separately, in any order, through different messages.
 */

// Serializes the operations, so that quick hovers never create two windows.
let queue: Promise<unknown> = Promise.resolve()
const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn)
  queue = next.catch(() => {})
  return next
}

/** Where the pointer is, as the menu item and the window report it. */
const pointer: Record<HoverWindowPointerTarget, boolean> = {
  anchor: false,
  window: false,
}
const pointerOnWindowOrAnchor = () => pointer.anchor || pointer.window

let hideTimer: ReturnType<typeof setTimeout> | undefined

const cancelHide = () => {
  clearTimeout(hideTimer)
  hideTimer = undefined
}

/** Forgets the window and its pointer; the caller closes the window. */
const forget = async () => {
  cancelHide()
  pointer.anchor = false
  pointer.window = false
  await HoverWindowStore.set(null)
}

const close = async (state: HoverWindowState) => {
  await forget()
  if (state.windowId != null) {
    await closeWindow(state.windowId, "Failed to close the hover window")
  }
}

/** The pointer entered or left the menu item or the window. */
export function onHoverWindowPointer(
  target: HoverWindowPointerTarget,
  inside: boolean,
): void {
  pointer[target] = inside
  cancelHide()
  if (pointerOnWindowOrAnchor()) return
  hideTimer = setTimeout(() => {
    hideTimer = undefined
    enqueue(async () => {
      // The pointer may have come back while the close was queued.
      if (pointerOnWindowOrAnchor()) return
      const state = await HoverWindowStore.get()
      if (state != null && !state.pinned) await close(state)
    }).catch(console.error)
  }, HOVER_WINDOW_HIDE_DELAY_MS)
}

/**
 * Shows the window for the hovered menu item, or moves the one shown, and
 * brings it to the front. A pin is kept until the window closes.
 */
export function showHoverWindow(param: ShowHoverWindowProps): Promise<void> {
  // A show comes from the pointer on the menu item.
  pointer.window = false
  onHoverWindowPointer("anchor", true)
  return enqueue(async () => {
    const { top, left, width, height, ...input } = param
    const current = await HoverWindowStore.get()

    if (
      current?.windowId != null &&
      (await windowExists(current.windowId)).exists
    ) {
      const pinned = current.pinned || input.pinned
      const position = await placeWithinScreen(top, left, width, height)
      await HoverWindowStore.set({ ...current, ...input, pinned })
      await chrome.windows.update(current.windowId, {
        ...position,
        focused: true,
      })
      return
    }

    const url = new URL(chrome.runtime.getURL(HOVER_CARD_WINDOW_PATH))
    url.searchParams.set(HOVER_WINDOW_MODE_PARAM, HOVER_WINDOW_MODE_HOVER)
    await createStoredWindow(
      HoverWindowStore,
      { ...input, windowId: null },
      { url: url.toString(), top, left, width, height },
    )
  })
}

/**
 * Closes the window at once, even when pinned, e.g. when the selection
 * changes or the menu closes. Only the menu item showing it closes it.
 */
export function hideHoverWindow(ownerId: string): Promise<void> {
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state?.ownerId === ownerId) await close(state)
  })
}

// The latest position not moved to yet. Moves come every frame while the
// page scrolls; only the latest one matters.
let pendingMove: MoveHoverWindowProps | null = null

/** Follows the menu item, e.g. while the page scrolls. */
export function moveHoverWindow(param: MoveHoverWindowProps): Promise<void> {
  const queued = pendingMove != null
  pendingMove = param
  if (queued) return Promise.resolve()
  return enqueue(async () => {
    const move = pendingMove
    pendingMove = null
    if (move == null) return
    const state = await HoverWindowStore.get()
    if (state?.windowId == null) return
    const found = await windowExists(state.windowId)
    if (!found.exists) return
    const position = await placeWithinScreen(
      move.top,
      move.left,
      found.window.width ?? HOVER_CARD_WINDOW_WIDTH,
      found.window.height ?? HOVER_CARD_WINDOW_HEIGHT,
    )
    await chrome.windows.update(state.windowId, position)
  })
}

/**
 * Turns the hover window into the kept window ("Keep"): it then follows the
 * selection, and the next hover opens a new window.
 * The kept window open before, if any, is closed, as only one exists.
 */
export function promoteHoverWindow(windowId: number): Promise<void> {
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state == null || state.windowId !== windowId) return
    const { commandId, option, title, text, pageLang } = state
    const previous = await HoverCardWindowStore.get()
    await Promise.all([
      HoverCardWindowStore.set({
        windowId,
        commandId,
        option,
        title,
        text,
        pageLang,
      }),
      forget(),
    ])
    if (previous?.windowId != null && previous.windowId !== windowId) {
      await closeWindow(previous.windowId, "Failed to close the kept window")
    }
  })
}

/** Forgets the window once the user closed it. */
export function onHoverWindowRemoved(windowId: number): Promise<void> {
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state?.windowId === windowId) await forget()
  })
}
