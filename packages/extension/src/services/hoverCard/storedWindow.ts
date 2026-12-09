import { getScreenSize } from "@/services/screen"
import { POPUP_TYPE } from "@/const"
import type { SessionStore } from "./sessionStore"

/*
 * Popup windows whose state is kept in session storage: the hover window
 * and the kept window. Runs in the service worker.
 */

/**
 * Keeps the window within the screen that has the point, or the current
 * window's screen when no screen has it, along the edge it went past:
 * Chrome refuses bounds mostly off the screen, e.g. a hover window
 * following its menu item scrolled out of view.
 */
export async function placeWithinScreen(
  top: number,
  left: number,
  width: number,
  height: number,
) {
  const screen = await getScreenSize({ top, left })
  const clamp = (value: number, start: number, room: number) =>
    // A window larger than the screen starts at its edge.
    Math.max(start, Math.min(value, start + room))
  return {
    top: clamp(top, screen.top, screen.height - height),
    left: clamp(left, screen.left, screen.width - width),
  }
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

/**
 * Runs the given operations one at a time, in the order they are given,
 * whether the earlier ones succeed or fail.
 */
export function createSerialQueue() {
  let queue: Promise<unknown> = Promise.resolve()
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn)
    queue = next.catch(() => {})
    return next
  }
}
