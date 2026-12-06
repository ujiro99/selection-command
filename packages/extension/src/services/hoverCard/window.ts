import { BaseStorage } from "@/services/storage/index"
import { SESSION_STORAGE_KEY } from "@/services/storage/const"
import type { HoverCardOption } from "@/types"

/**
 * A hover card reopened as a separate window ("Keep").
 * The window stays open and follows the selection on web pages.
 */

export const HOVER_CARD_WINDOW_PATH = "src/hover_card_window.html"
export const HOVER_CARD_WINDOW_WIDTH = 420
export const HOVER_CARD_WINDOW_HEIGHT = 320

// Wait until the selection settles before running the provider again.
export const HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS = 300

/**
 * Shared state of the window, kept in session storage.
 * Content scripts update the input; the window page renders it.
 * null while no window is open.
 */
export type HoverCardWindowState = {
  /** null until the window is created. */
  windowId: number | null
  /** Command that opened the window. Its popupOption keeps the window size. */
  commandId: string
  /** Option of that command: provider, target language, ... */
  option: HoverCardOption
  /** Command title, used as the window title. */
  title: string
  text: string
  /** Language of the page the text was selected on. */
  pageLang?: string
  /**
   * True while the window shows its content in a Picture-in-Picture window
   * and is minimized. Opening the window again then must not restore it.
   */
  pictureInPicture?: boolean
}

export type HoverCardWindowInput = Omit<
  HoverCardWindowState,
  "windowId" | "pictureInPicture"
>

export type OpenHoverCardWindowProps = HoverCardWindowInput & {
  top: number
  left: number
  /** Size last set by the user. The default size is used when omitted. */
  width?: number
  height?: number
}

const KEY = SESSION_STORAGE_KEY.HOVER_CARD_WINDOW

export const HoverCardWindowStore = {
  get: () => BaseStorage.get<HoverCardWindowState | null>(KEY),
  set: (state: HoverCardWindowState | null) => BaseStorage.set(KEY, state),
  subscribe: (cb: (state: HoverCardWindowState | null) => void) =>
    BaseStorage.addListener<HoverCardWindowState | null>(
      KEY,
      (v: HoverCardWindowState | null) => cb(v ?? null),
    ),

  /**
   * Replace the input text of the open window.
   * Does nothing when no window is open or the input is unchanged.
   * Also does nothing while the window is being created: the service worker
   * sets its windowId then, and writing back the state read before that
   * would drop the windowId.
   */
  async updateInput(text: string, pageLang?: string): Promise<void> {
    const state = await HoverCardWindowStore.get()
    if (state == null || state.windowId == null) return
    if (state.text === text && state.pageLang === pageLang) return
    await HoverCardWindowStore.set({ ...state, text, pageLang })
  },
  /** Records whether the window is shown in Picture-in-Picture. */
  async setPictureInPicture(pictureInPicture: boolean): Promise<void> {
    const state = await HoverCardWindowStore.get()
    if (state == null || !!state.pictureInPicture === pictureInPicture) return
    await HoverCardWindowStore.set({ ...state, pictureInPicture })
  },
}
