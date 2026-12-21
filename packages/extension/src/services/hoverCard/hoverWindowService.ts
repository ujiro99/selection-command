import { closeWindow, windowExists } from "@/services/chrome"
import {
  HOVER_CARD_WINDOW_PATH,
  HOVER_CARD_WINDOW_WIDTH,
  HOVER_CARD_WINDOW_HEIGHT,
  HoverCardWindowStore,
} from "./window"
import {
  HOVER_WINDOW_FOCUS_CLOSE_DELAY_MS,
  HOVER_WINDOW_HIDE_DELAY_MS,
  HoverWindowStore,
  type HoverWindowPointerTarget,
  type HoverWindowResizeProps,
  type HoverWindowState,
  type MoveHoverWindowProps,
  type ShowHoverWindowProps,
} from "./hoverWindow"
import {
  createStoredWindow,
  createSerialQueue,
  placeWithinScreen,
} from "./storedWindow"
import { logHoverCard } from "./log"

/*
 * Service worker side of the window opened on hover.
 * Only one such window exists; a hover on another item reuses it.
 * The window opens focused: an inactive window (focused: false) is placed
 * behind the browser window on macOS, and extensions cannot keep a window
 * on top otherwise. The page loses the focus, but keeps the selection, and
 * the menu stays open while the window is shown (holdOpen).
 *
 * The window hides once the pointer has been on neither the menu item nor
 * the window for a grace period (see HoverWindowPointerTarget). The
 * reports come in any order, through different messages.
 * On macOS, Chrome gives the page no mouse events while the window has the
 * focus (only a leave on the first move), so the page cannot tell where the
 * pointer is then: the window tells it left, and the window also closes
 * once another window takes the focus.
 */

// Serializes the operations, so that quick hovers never create two windows.
const enqueue = createSerialQueue()

/** Where the pointer is, as the menu item and the window report it. */
const pointer: Record<HoverWindowPointerTarget, boolean> = {
  anchor: false,
  window: false,
}
const pointerOnWindowOrAnchor = () => pointer.anchor || pointer.window

let hideTimer: ReturnType<typeof setTimeout> | undefined
let focusCloseTimer: ReturnType<typeof setTimeout> | undefined

const cancelFocusClose = () => {
  clearTimeout(focusCloseTimer)
  focusCloseTimer = undefined
}

const cancelHide = () => {
  clearTimeout(hideTimer)
  hideTimer = undefined
}

// Keep the trailing save in the worker so closing the window cannot lose it.
// Checkpoint long drags even when resize events never pause.
const RESIZE_DEBOUNCE_MS = 200
const RESIZE_MAX_WAIT_MS = 1000
type SaveSize = (
  commandId: string,
  width: number,
  height: number,
) => Promise<void>
let pendingResize:
  | {
      size: HoverWindowResizeProps
      save: SaveSize
      debounce: ReturnType<typeof setTimeout>
      checkpoint: ReturnType<typeof setTimeout>
    }
  | undefined

const clearResize = () => {
  if (!pendingResize) return
  clearTimeout(pendingResize.debounce)
  clearTimeout(pendingResize.checkpoint)
  pendingResize = undefined
}

const flushResize = async () => {
  if (!pendingResize) return
  const { size, save } = pendingResize
  clearResize()
  // A storage error must not prevent closing or reusing the window.
  await save(size.commandId, size.width, size.height).catch(console.error)
}

const queueResizeSave = () => enqueue(flushResize).catch(console.error)

export function onHoverWindowResize(
  size: HoverWindowResizeProps,
  save: SaveSize,
): Promise<void> {
  return enqueue(async () => {
    // Reuse and close both flush the pending size. Only the first event of
    // each burst needs to read session storage.
    const state = pendingResize?.size ?? (await HoverWindowStore.get())
    if (state?.windowId !== size.windowId || state.commandId !== size.commandId)
      return
    if (hideTimer != null) scheduleHide()
    clearTimeout(pendingResize?.debounce)
    pendingResize = {
      size,
      save,
      debounce: setTimeout(queueResizeSave, RESIZE_DEBOUNCE_MS),
      checkpoint:
        pendingResize?.checkpoint ??
        setTimeout(queueResizeSave, RESIZE_MAX_WAIT_MS),
    }
  })
}

/** Forgets the window and its pointer; the caller closes the window. */
const forget = async () => {
  cancelHide()
  cancelFocusClose()
  pointer.anchor = false
  pointer.window = false
  await flushResize()
  await HoverWindowStore.set(null)
}

const close = async (state: HoverWindowState, reason: string) => {
  logHoverCard("hover window closed:", reason)
  await forget()
  if (state.windowId != null) {
    await closeWindow(state.windowId, "Failed to close the hover window")
  }
}

/** Hides the window once the grace period passes, unless cancelled. */
const scheduleHide = () => {
  cancelHide()
  hideTimer = setTimeout(() => {
    hideTimer = undefined
    enqueue(async () => {
      // The pointer may have come back while the close was queued.
      if (pointerOnWindowOrAnchor()) return
      const state = await HoverWindowStore.get()
      if (state != null) await close(state, "pointer left")
    }).catch(console.error)
  }, HOVER_WINDOW_HIDE_DELAY_MS)
}

/** The pointer entered or left the menu item or the window. */
export function onHoverWindowPointer(
  target: HoverWindowPointerTarget,
  inside: boolean,
): void {
  pointer[target] = inside
  // The pointer is on one of them only. The item may not tell it left,
  // e.g. on macOS, where the page gets no mouse events while the window has
  // the focus.
  if (inside) pointer[target === "anchor" ? "window" : "anchor"] = false
  cancelHide()
  if (pointerOnWindowOrAnchor()) return
  scheduleHide()
}

/**
 * Shows the window for the hovered menu item, or moves the one shown, and
 * brings it to the front.
 */
export function showHoverWindow(param: ShowHoverWindowProps): Promise<void> {
  // A show comes from the pointer on the menu item. A click on the item
  // gave the focus to the page just before: the window stays.
  cancelFocusClose()
  onHoverWindowPointer("anchor", true)
  return enqueue(async () => {
    await flushResize()
    const { top, left, width, height, ...input } = param
    const current = await HoverWindowStore.get()

    if (
      current?.windowId != null &&
      (await windowExists(current.windowId)).exists
    ) {
      const position = await placeWithinScreen(top, left, width, height)
      // Not merged into the previous input: a message drops undefined values,
      // so its blocks would stay.
      const { windowId, bounds } = current
      await HoverWindowStore.set({ ...input, windowId, bounds })
      // Resize too: another item's command may have another saved size, and
      // the bounds change would otherwise save this size into it.
      await chrome.windows.update(current.windowId, {
        ...position,
        width,
        height,
        focused: true,
      })
      return
    }

    const created = await createStoredWindow(
      HoverWindowStore,
      { ...input, windowId: null },
      {
        url: chrome.runtime.getURL(HOVER_CARD_WINDOW_PATH),
        top,
        left,
        width,
        height,
      },
    )
    // Queued after this operation: its bounds are known only now.
    if (created) onHoverWindowBoundsChanged(created).catch(console.error)
  })
}

/**
 * Closes the window at once, e.g. when the selection
 * changes or the menu closes. Only the menu item showing it closes it.
 */
export function hideHoverWindow(
  ownerId: string,
  reason: string,
): Promise<void> {
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state?.ownerId === ownerId) await close(state, reason)
  })
}

/**
 * Records where the window is, so that the page tells the pointer on the
 * window's edge from the pointer back on the page.
 */
export function onHoverWindowBoundsChanged(
  window: chrome.windows.Window,
): Promise<void> {
  const { id, top, left, width, height } = window
  if (top == null || left == null || width == null || height == null) {
    return Promise.resolve()
  }
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state == null || state.windowId !== id) return
    // The pointer may be on the window's frame, resizing it: the hide waits
    // until the window stops changing.
    if (hideTimer != null) scheduleHide()
    // The committed bounds are saved by the browser event handler.
    clearResize()
    const b = state.bounds
    if (
      b?.top === top &&
      b.left === left &&
      b.width === width &&
      b.height === height
    ) {
      return
    }
    await HoverWindowStore.set({
      ...state,
      bounds: { top, left, width, height },
    })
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
 * @returns Whether the window was the hover window and is kept now.
 */
export function promoteHoverWindow(windowId: number): Promise<boolean> {
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state == null || state.windowId !== windowId) return false
    const { commandId, option, title, text, pageLang, blocks } = state
    const previous = await HoverCardWindowStore.get()
    await Promise.all([
      HoverCardWindowStore.set({
        windowId,
        commandId,
        option,
        title,
        text,
        pageLang,
        blocks,
      }),
      forget(),
    ])
    logHoverCard("hover window closed:", "kept")
    if (previous?.windowId != null && previous.windowId !== windowId) {
      await closeWindow(previous.windowId, "Failed to close the kept window")
    }
    return true
  })
}

/**
 * Closes the window once another window takes the focus, e.g. on a click on
 * the page: on macOS, the page gets no mouse events while the window has
 * the focus, so it cannot tell the pointer left.
 * It closes after a delay, which a show cancels: a click on a menu item
 * gives the focus to the page before it shows the window.
 * A focus out of the browser, e.g. to another app, keeps it.
 * Set at once, so that a show right after it cancels it; the last focus
 * change wins.
 * onClosed gets the closed state, e.g. to close the menu too: on macOS, the
 * page does not get the click that took the focus.
 */
export function onHoverWindowFocusChanged(
  windowId: number,
  onClosed?: (state: HoverWindowState) => void,
): void {
  cancelFocusClose()
  focusCloseTimer = setTimeout(() => {
    focusCloseTimer = undefined
    enqueue(async () => {
      const state = await HoverWindowStore.get()
      // windowId is null while the window is being created, and it takes
      // the focus then.
      if (state?.windowId == null || state.windowId === windowId) return
      await close(state, "focus moved")
      onClosed?.(state)
    }).catch(console.error)
  }, HOVER_WINDOW_FOCUS_CLOSE_DELAY_MS)
}

/** Forgets the window once the user closed it. */
export function onHoverWindowRemoved(windowId: number): Promise<void> {
  return enqueue(async () => {
    const state = await HoverWindowStore.get()
    if (state?.windowId === windowId) {
      logHoverCard("hover window closed:", "by the user")
      await forget()
    }
  })
}
