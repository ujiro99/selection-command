import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import type { OpenHoverCardWindowProps } from "./window"
import type { HoverCardCommand } from "@/types"

/**
 * Approximate height of a popup window's title bar, which is above its
 * content. Subtracted so that the content starts where the card was.
 */
const WINDOW_TITLE_BAR_HEIGHT = 28

/**
 * Open the hover card window that stays open and follows the selection.
 * Runs in the content script.
 * @param at - Where the window's content starts, in the page's client
 *   coordinates, e.g. the top-left corner of the card it replaces.
 */
export function openHoverCardWindow(
  command: HoverCardCommand,
  text: string,
  at: { x: number; y: number },
) {
  // Screen coordinates; the browser UI height is added to the page offset.
  const toolbarHeight = window.outerHeight - window.innerHeight
  return Ipc.send<OpenHoverCardWindowProps>(
    ServiceWorkerCommand.openHoverCardWindow,
    {
      commandId: command.id,
      option: command.hoverCardOption,
      title: command.title,
      text,
      pageLang: document.documentElement.lang,
      top: Math.floor(
        window.screenY + toolbarHeight + at.y - WINDOW_TITLE_BAR_HEIGHT,
      ),
      left: Math.floor(window.screenX + at.x),
      // Restore the size the user set last time, as search popups do.
      width: command.popupOption?.width,
      height: command.popupOption?.height,
    },
  )
}
