import { adjustWindowPosition } from "@/services/chrome"
import { getScreenSize } from "@/services/screen"
import { POPUP_TYPE } from "@/const"
import type { SessionStore } from "./sessionStore"

/*
 * Popup windows whose state is kept in session storage: the hover window
 * and the kept window. Runs in the service worker.
 */

/** Moves the window into the screen that has the point. */
export async function placeWithinScreen(
  top: number,
  left: number,
  width: number,
  height: number,
) {
  const screen = await getScreenSize({ top, left })
  return adjustWindowPosition(top, left, width, height, screen)
}

/**
 * Creates a popup window for the state, and records its id in the store.
 * The state is written before the window is created, so the page can read
 * it on load; its windowId is null until then.
 * @returns The created window.
 */
export async function createStoredWindow<T extends { windowId: number | null }>(
  store: SessionStore<T>,
  state: T,
  bounds: {
    url: string
    top: number
    left: number
    width: number
    height: number
  },
): Promise<chrome.windows.Window | undefined> {
  await store.set({ ...state, windowId: null })
  try {
    const position = await placeWithinScreen(
      bounds.top,
      bounds.left,
      bounds.width,
      bounds.height,
    )
    const created = await chrome.windows.create({
      url: bounds.url,
      type: POPUP_TYPE.POPUP,
      width: bounds.width,
      height: bounds.height,
      ...position,
    })
    // Read again: the input may have changed while the window was created.
    const current = await store.get()
    if (current != null && created?.id != null) {
      await store.set({ ...current, windowId: created.id })
    }
    return created
  } catch (e) {
    await store.set(null)
    throw e
  }
}
