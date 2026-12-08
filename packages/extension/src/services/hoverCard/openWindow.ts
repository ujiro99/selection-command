import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  HOVER_CARD_WINDOW_WIDTH,
  HOVER_CARD_WINDOW_HEIGHT,
  type OpenHoverCardWindowProps,
} from "./window"
import {
  HOVER_WINDOW_GAP,
  type MoveHoverWindowProps,
  type ShowHoverWindowProps,
} from "./hoverWindow"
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

/*
 * EXPERIMENT: the window opened on hover (see hoverWindow.ts).
 */

const DEFAULT_HOVER_WINDOW_SIZE = {
  width: HOVER_CARD_WINDOW_WIDTH,
  height: HOVER_CARD_WINDOW_HEIGHT,
}

// Top of the screen's available area. Chrome has it, though it is not in
// TypeScript's DOM library.
const screenTop = (): number =>
  (window.screen as Screen & { availTop?: number }).availTop ?? 0

/**
 * Screen position of a window placed above the anchor, like the card,
 * or below it when there is no room above.
 */
function hoverWindowPosition(
  anchor: DOMRect,
  height: number,
): { top: number; left: number } {
  const toolbarHeight = window.outerHeight - window.innerHeight
  const pageTop = window.screenY + toolbarHeight
  const above = pageTop + anchor.top - HOVER_WINDOW_GAP - height
  const top =
    above >= screenTop()
      ? above
      : pageTop + anchor.bottom + HOVER_WINDOW_GAP
  return {
    top: Math.floor(top),
    left: Math.floor(window.screenX + anchor.left),
  }
}

/**
 * The strip of the page between the anchor and the window, in client
 * coordinates. The pointer crosses it on the way to the window, so it
 * counts as the anchor (HoverWindowBridge).
 */
export function hoverWindowGapRect(
  anchor: DOMRect,
  command: HoverCardCommand,
): { top: number; left: number; width: number; height: number } {
  const { width, height } = hoverWindowSize(command)
  const { top } = hoverWindowPosition(anchor, height)
  const pageTop = window.screenY + (window.outerHeight - window.innerHeight)
  const above = top < pageTop + anchor.top
  // A pixel more on each side, so that no line is left between them.
  const gap = HOVER_WINDOW_GAP + 2
  return {
    top: above ? anchor.top - gap + 1 : anchor.bottom - 1,
    left: anchor.left,
    width: Math.max(anchor.width, width),
    height: gap,
  }
}

const hoverWindowSize = (command: HoverCardCommand) => ({
  width: command.popupOption?.width ?? DEFAULT_HOVER_WINDOW_SIZE.width,
  height: command.popupOption?.height ?? DEFAULT_HOVER_WINDOW_SIZE.height,
})

export function showHoverWindow(
  command: HoverCardCommand,
  text: string,
  anchor: DOMRect,
  pinned: boolean,
) {
  const size = hoverWindowSize(command)
  return Ipc.send<ShowHoverWindowProps>(ServiceWorkerCommand.showHoverWindow, {
    commandId: command.id,
    option: command.hoverCardOption,
    title: command.title,
    text,
    pageLang: document.documentElement.lang,
    pinned,
    requestedAt: Date.now(),
    ...size,
    ...hoverWindowPosition(anchor, size.height),
  })
}

export function hideHoverWindow(force = false) {
  return Ipc.send(ServiceWorkerCommand.hideHoverWindow, { force })
}

export function moveHoverWindow(command: HoverCardCommand, anchor: DOMRect) {
  return Ipc.send<MoveHoverWindowProps>(
    ServiceWorkerCommand.moveHoverWindow,
    hoverWindowPosition(anchor, hoverWindowSize(command).height),
  )
}
