import { windowExists } from "@/services/chrome"
import { Settings } from "@/services/settings/settings"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { isHoverCardCommand } from "@/lib/commandGuards"
import {
  HOVER_CARD_WINDOW_PATH,
  HOVER_CARD_WINDOW_WIDTH,
  HOVER_CARD_WINDOW_HEIGHT,
  HoverCardWindowStore,
  type OpenHoverCardWindowProps,
  type SavePictureInPictureSizeProps,
} from "./window"
import { createStoredWindow } from "./storedWindow"
import { HoverWindowStore } from "./hoverWindow"

/*
 * Service worker side of the hover card window.
 * Only one window exists at a time; opening another reuses it.
 */

// Serializes the opens, so that quick calls (e.g. a repeated shortcut key)
// never create two windows, the first of which nothing would track.
let openQueue: Promise<unknown> = Promise.resolve()

export function openHoverCardWindow(
  param: OpenHoverCardWindowProps,
): Promise<void> {
  const run = () => openOrReuseWindow(param)
  const next = openQueue.then(run, run)
  openQueue = next.catch(() => {})
  return next
}

async function openOrReuseWindow(
  param: OpenHoverCardWindowProps,
): Promise<void> {
  const { top, left, width: savedWidth, height: savedHeight, ...input } = param
  const current = await HoverCardWindowStore.get()

  const windowId = current?.windowId
  const found = windowId != null ? await windowExists(windowId) : null
  if (current != null && windowId != null && found?.exists) {
    await HoverCardWindowStore.set({ ...current, ...input })
    // A minimized window is in Picture-in-Picture, which shows the content
    // on top already: restoring it would only show an empty page.
    if (found.window.state !== "minimized") {
      await chrome.windows.update(windowId, { focused: true })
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

/**
 * Whether the window shows the hover card page: the kept window or the
 * hover window. Judged by its tab's URL, as its id is stored only after the
 * window is created, which may be after it gets the focus.
 */
export async function isHoverCardWindow(windowId: number): Promise<boolean> {
  const pageUrl = chrome.runtime.getURL(HOVER_CARD_WINDOW_PATH)
  const tabs = await chrome.tabs.query({ windowId })
  return tabs.some((t) => (t.pendingUrl || t.url)?.startsWith(pageUrl))
}

/**
 * Keeps the size the user set for the content in Picture-in-Picture, so
 * that the next PiP window opens with it.
 */
export async function savePictureInPictureSize({
  commandId,
  width,
  height,
}: SavePictureInPictureSizeProps): Promise<void> {
  const { commands } = await enhancedSettings.get()
  const command = commands.find((c) => c.id === commandId)
  if (command == null || !isHoverCardCommand(command)) return
  const saved = command.pictureInPictureOption
  if (saved?.width === width && saved?.height === height) return
  await Settings.updateCommands([
    { ...command, pictureInPictureOption: { width, height } },
  ])
}
