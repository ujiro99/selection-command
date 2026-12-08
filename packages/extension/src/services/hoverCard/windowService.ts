import { windowExists } from "@/services/chrome"
import {
  HOVER_CARD_WINDOW_PATH,
  HOVER_CARD_WINDOW_WIDTH,
  HOVER_CARD_WINDOW_HEIGHT,
  HoverCardWindowStore,
  type OpenHoverCardWindowProps,
} from "./window"
import { createStoredWindow } from "./storedWindow"
import { HoverWindowStore } from "./hoverWindow"

/*
 * Service worker side of the hover card window.
 * Only one window exists at a time; opening another reuses it.
 */

export async function openHoverCardWindow(
  param: OpenHoverCardWindowProps,
): Promise<void> {
  const { top, left, width: savedWidth, height: savedHeight, ...input } = param
  const current = await HoverCardWindowStore.get()

  if (
    current?.windowId != null &&
    (await windowExists(current.windowId)).exists
  ) {
    await HoverCardWindowStore.set({ ...current, ...input })
    // In Picture-in-Picture, the content is already shown on top, and
    // restoring the minimized window would only show an empty page.
    if (!current.pictureInPicture) {
      await chrome.windows.update(current.windowId, { focused: true })
    }
    return
  }

  await createStoredWindow(
    HoverCardWindowStore,
    { ...input, windowId: null },
    {
      url: chrome.runtime.getURL(HOVER_CARD_WINDOW_PATH),
      top,
      left,
      width: savedWidth ?? HOVER_CARD_WINDOW_WIDTH,
      height: savedHeight ?? HOVER_CARD_WINDOW_HEIGHT,
    },
  )
}

/** Stop following the selection once the window is closed. */
export async function onHoverCardWindowRemoved(windowId: number) {
  const state = await HoverCardWindowStore.get()
  if (state?.windowId === windowId) {
    await HoverCardWindowStore.set(null)
  }
}

/**
 * Id of the command shown in the window, when it is the kept window or the
 * hover window; null otherwise. Used to keep the size the user set.
 */
export async function getHoverCardWindowCommandId(
  windowId: number,
): Promise<string | null> {
  const [kept, hover] = await Promise.all([
    HoverCardWindowStore.get(),
    HoverWindowStore.get(),
  ])
  const state = [kept, hover].find((s) => s?.windowId === windowId)
  return state?.commandId ?? null
}
