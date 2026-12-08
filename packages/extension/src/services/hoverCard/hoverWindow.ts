import { BaseStorage } from "@/services/storage/index"
import { SESSION_STORAGE_KEY } from "@/services/storage/const"
import type { HoverCardWindowInput } from "./window"

/*
 * EXPERIMENT: show the hover card result in a browser window (chrome.windows)
 * instead of a card on the page, from the moment the menu item is hovered.
 * A click on "Keep" in that window is a user activation of the extension
 * page, so it can move into Picture-in-Picture with a single click.
 * See the PR description for what this experiment measures.
 */

/** Turns the experiment on: hover opens a window instead of the card. */
export const HOVER_CARD_WINDOW_ON_HOVER = true

/** Query of the window page in hover mode. */
export const HOVER_WINDOW_MODE_PARAM = "mode"
export const HOVER_WINDOW_MODE_HOVER = "hover"

/**
 * Grace period to move the pointer from the menu item to the window.
 * Longer than the card's: the window reports the pointer through the
 * service worker, which takes a few messages.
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
   * Date.now() in the content script when the show was requested. The window
   * shows the time it took to display, to measure the latency.
   */
  requestedAt: number
}

export type ShowHoverWindowProps = Omit<HoverWindowState, "windowId"> & {
  top: number
  left: number
  width?: number
  height?: number
}

export type MoveHoverWindowProps = { top: number; left: number }

export type HoverWindowPointerProps = { inside: boolean }

export type PromoteHoverWindowProps = { windowId: number }

const KEY = SESSION_STORAGE_KEY.HOVER_CARD_HOVER_WINDOW

export const HoverWindowStore = {
  get: () => BaseStorage.get<HoverWindowState | null>(KEY),
  set: (state: HoverWindowState | null) => BaseStorage.set(KEY, state),
  subscribe: (cb: (state: HoverWindowState | null) => void) =>
    BaseStorage.addListener<HoverWindowState | null>(
      KEY,
      (v: HoverWindowState | null) => cb(v ?? null),
    ),
}

/** Whether the window page was opened on hover. */
export const isHoverWindowPage = (search: string = location.search) =>
  new URLSearchParams(search).get(HOVER_WINDOW_MODE_PARAM) ===
  HOVER_WINDOW_MODE_HOVER
