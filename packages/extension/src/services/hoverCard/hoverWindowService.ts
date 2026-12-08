import {
  adjustWindowPosition,
  closeWindow,
  windowExists,
} from "@/services/chrome"
import { getScreenSize } from "@/services/screen"
import { POPUP_TYPE } from "@/const"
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
  type MoveHoverWindowProps,
  type ShowHoverWindowProps,
} from "./hoverWindow"

/*
 * EXPERIMENT: service worker side of the window opened on hover.
 * Only one such window exists; a hover on another item reuses it.
 * The window opens focused: an inactive window (focused: false) is placed
 * behind the browser window on macOS, and extensions cannot keep a window
 * on top otherwise. The page loses the focus, but keeps the selection, and
 * the menu stays open while the window is shown (holdOpen).
 */

// Serializes the operations, so that quick hovers never create two windows.
let queue: Promise<unknown> = Promise.resolve()
const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn)
  queue = next.catch(() => {})
  return next
}

let hideTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Whether the pointer is on the window, as the window page reports.
 * The messages from the page and the window travel separately, so "left the
 * menu item" may arrive after "entered the window", and must not hide it.
 */
let pointerInside = false

const cancelHide = () => {
  clearTimeout(hideTimer)
  hideTimer = undefined
}

async function placeWithinScreen(
  top: number,
  left: number,
  width: number,
  height: number,
) {
  const screen = await getScreenSize({ top, left })
  return adjustWindowPosition(top, left, width, height, screen)
}

export function showHoverWindow(param: ShowHoverWindowProps): Promise<void> {
  cancelHide()
  // The pointer is on the menu item, not on the window.
  pointerInside = false
  return enqueue(async () => {
    const { top, left, width, height, ...input } = param
    const [position, current] = await Promise.all([
      placeWithinScreen(top, left, width, height),
      HoverWindowStore.get(),
    ])

    if (
      current?.windowId != null &&
      (await windowExists(current.windowId)).exists
    ) {
      // Keep the pin once set, until the window closes.
      const pinned = current.pinned || input.pinned
      await HoverWindowStore.set({ ...current, ...input, pinned })
      // Bring it to the front too: the page may have the focus again.
      await chrome.windows.update(current.windowId, {
        ...position,
        focused: true,
      })
      return
    }

    await HoverWindowStore.set({ ...input, windowId: null })
    const url = new URL(chrome.runtime.getURL(HOVER_CARD_WINDOW_PATH))
    url.searchParams.set(HOVER_WINDOW_MODE_PARAM, HOVER_WINDOW_MODE_HOVER)
    try {
      const created = await chrome.windows.create({
        url: url.toString(),
        type: POPUP_TYPE.POPUP,
        width,
        height,
        ...position,
      })
      const state = await HoverWindowStore.get()
      if (state != null && created?.id != null) {
        await HoverWindowStore.set({ ...state, windowId: created.id })
      }
    } catch (e) {
      await HoverWindowStore.set(null)
      throw e
    }
  })
}

const closeHoverWindow = () =>
  enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state == null) return
    pointerInside = false
    await HoverWindowStore.set(null)
    if (state.windowId != null) {
      await closeWindow(state.windowId, "Failed to close the hover window")
    }
  })

/**
 * Hides the window after a grace period, unless it is pinned or the pointer
 * comes back (showHoverWindow, or the pointer entering the window).
 * @param force - Closes it at once, even when pinned, e.g. when the
 *   selection changes or the menu closes.
 */
export async function hideHoverWindow(force = false): Promise<void> {
  cancelHide()
  if (force) {
    await closeHoverWindow()
    return
  }
  if (pointerInside) return
  const state = await HoverWindowStore.get()
  // The pointer may have entered the window while the state was read.
  if (state == null || state.pinned || pointerInside) return
  // Another call may have set a timer meanwhile. Entering the window or
  // the menu item again cancels this one.
  cancelHide()
  hideTimer = setTimeout(() => {
    hideTimer = undefined
    closeHoverWindow().catch(console.error)
  }, HOVER_WINDOW_HIDE_DELAY_MS)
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

/** The pointer entered or left the window. */
export async function onHoverWindowPointer(inside: boolean): Promise<void> {
  pointerInside = inside
  if (inside) {
    cancelHide()
    return
  }
  await hideHoverWindow()
}

/**
 * Turns the hover window into the kept window ("Keep"): it then follows the
 * selection, and the next hover opens a new window.
 * The kept window open before, if any, is closed, as only one exists.
 */
export function promoteHoverWindow(windowId: number): Promise<void> {
  cancelHide()
  pointerInside = false
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state == null || state.windowId !== windowId) return
    const { commandId, option, title, text, pageLang } = state
    const previous = await HoverCardWindowStore.get()
    await HoverCardWindowStore.set({
      windowId,
      commandId,
      option,
      title,
      text,
      pageLang,
    })
    await HoverWindowStore.set(null)
    if (previous?.windowId != null && previous.windowId !== windowId) {
      await closeWindow(previous.windowId, "Failed to close the kept window")
    }
  })
}

/** Forgets the window once the user closed it. */
export async function onHoverWindowRemoved(windowId: number): Promise<void> {
  const state = await HoverWindowStore.get()
  if (state?.windowId === windowId) {
    cancelHide()
    pointerInside = false
    await HoverWindowStore.set(null)
  }
}
