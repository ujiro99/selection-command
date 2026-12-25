import { SESSION_STORAGE_KEY } from "@/services/storage/const"
import { createSessionStore } from "./sessionStore"
import type { HoverCardWindowInput } from "./window"

/*
 * The hover window: the hover card result is shown in a browser window
 * (chrome.windows) next to the menu item, from the moment it is hovered.
 * A click on "Keep" in that window is a user activation of the extension
 * page, so it can move into Picture-in-Picture with a single click.
 */

/**
 * Grace period to move the pointer from the menu item to the window.
 * The window reports the pointer through the service worker, which takes a
 * few messages.
 */
export const HOVER_WINDOW_HIDE_DELAY_MS = 500

/**
 * Delay before the window closes once another window takes the focus. A
 * click on a menu item gives the focus to the page first, and its show
 * comes right after: the show keeps the window.
 */
export const HOVER_WINDOW_FOCUS_CLOSE_DELAY_MS = 150

/** Gap between the menu item and the window. */
export const HOVER_WINDOW_GAP = 4

/**
 * Margin around the window, in screen pixels, where the pointer on the page
 * does not count as back on the page: the resize handles of a window reach
 * a little outside it, and the pointer crosses the gap on its way.
 */
export const HOVER_WINDOW_MARGIN = 16

/** Screen bounds of a window. */
export type WindowBounds = {
  top: number
  left: number
  width: number
  height: number
}

/**
 * State of the window opened on hover, kept in session storage.
 * null while no window is shown.
 */
export type HoverWindowState = HoverCardWindowInput & {
  /** null until the window is created. */
  windowId: number | null
  /**
   * The menu item that shows the window, unique across tabs. The item reads
   * from this whether it shows the window, and closes only its own.
   */
  ownerId: string
  /** The tab of the menu item, which the service worker records. */
  ownerTabId?: number
  /** Screen bounds of the window, once known; updated as it moves. */
  bounds?: WindowBounds
}

export type ShowHoverWindowProps = Omit<HoverWindowState, "windowId"> & {
  top: number
  left: number
  width: number
  height: number
}

export type HoverWindowResizeProps = {
  windowId: number
  commandId: string
  width: number
  height: number
}

export type MoveHoverWindowProps = { top: number; left: number }

/**
 * Where the pointer is: on the menu item, or on the window. The window
 * hides once the pointer is on neither.
 * - anchor: the menu item reports it enters and leaves. A leave off the
 *   page while the page has no focus is not told: the pointer is not known
 *   to have left the item, e.g. on macOS, where it comes on the first move
 *   once the window has the focus. The page tells it on its next move, off
 *   the item.
 * - window: the window page reports it enters. The page the menu is on
 *   reports it left, once the pointer moves on that page: off the window but
 *   not on the page, e.g. on the window's frame while resizing it, the
 *   pointer still counts as on the window. On macOS, where the page gets no
 *   moves while the window has the focus, the window page reports it left.
 * Entering one means leaving the other.
 */
export type HoverWindowPointerTarget = "anchor" | "window"

export type HoverWindowPointerProps = {
  target: HoverWindowPointerTarget
  inside: boolean
}

export type HideHoverWindowProps = {
  ownerId: string
  /** Why it closes, for the debug log. */
  reason: string
}

export type PromoteHoverWindowProps = { windowId: number }

export const HoverWindowStore = createSessionStore<HoverWindowState>(
  SESSION_STORAGE_KEY.HOVER_CARD_HOVER_WINDOW,
)
