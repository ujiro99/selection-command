import { SESSION_STORAGE_KEY } from "@/services/storage/const"
import { createSessionStore } from "./sessionStore"
import type { HoverCardWindowInput } from "./window"

/*
 * The hover window: the hover card result is shown in a browser window
 * (chrome.windows) next to the menu item, from the moment it is hovered.
 * A click on "Keep" in that window is a user activation of the extension
 * page, so it can move into Picture-in-Picture with a single click.
 */

/** Query of the window page in hover mode. */
export const HOVER_WINDOW_MODE_PARAM = "mode"
export const HOVER_WINDOW_MODE_HOVER = "hover"

/**
 * Grace period to move the pointer from the menu item to the window.
 * The window reports the pointer through the service worker, which takes a
 * few messages.
 */
export const HOVER_WINDOW_HIDE_DELAY_MS = 500

/** Gap between the menu item and the window. */
export const HOVER_WINDOW_GAP = 4

/**
 * State of the window opened on hover, kept in session storage.
 * null while no window is shown.
 */
export type HoverWindowState = HoverCardWindowInput & {
  /** null until the window is created. */
  windowId: number | null
  /** Stays open when the pointer leaves, after a click on the menu item. */
  pinned: boolean
  /**
   * The menu item that shows the window, unique across tabs. The item reads
   * from this whether it shows the window, and closes only its own.
   */
  ownerId: string
}

export type ShowHoverWindowProps = Omit<HoverWindowState, "windowId"> & {
  top: number
  left: number
  width: number
  height: number
}

export type MoveHoverWindowProps = { top: number; left: number }

/**
 * Where the pointer is reported from: the menu item, or the window. The
 * window hides once the pointer has left both.
 */
export type HoverWindowPointerTarget = "anchor" | "window"

export type HoverWindowPointerProps = {
  target: HoverWindowPointerTarget
  inside: boolean
}

export type HideHoverWindowProps = { ownerId: string }

export type PromoteHoverWindowProps = { windowId: number }

export const HoverWindowStore = createSessionStore<HoverWindowState>(
  SESSION_STORAGE_KEY.HOVER_CARD_HOVER_WINDOW,
)

/** Whether the window page was opened on hover. */
export const isHoverWindowPage = () =>
  new URLSearchParams(location.search).get(HOVER_WINDOW_MODE_PARAM) ===
  HOVER_WINDOW_MODE_HOVER
