import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  HOVER_CARD_WINDOW_WIDTH,
  HOVER_CARD_WINDOW_HEIGHT,
  type OpenHoverCardWindowProps,
} from "./window"
import {
  HOVER_WINDOW_GAP,
  HOVER_WINDOW_MARGIN,
  type WindowBounds,
  type HideHoverWindowProps,
  type HoverWindowPointerProps,
  type HoverWindowPointerTarget,
  type MoveHoverWindowProps,
  type ShowHoverWindowProps,
} from "./hoverWindow"
import type { HoverCardCommand } from "@/types"
import { getSelectionBlocks } from "./selectionBlocks"
import { TRANSLATE_MAX_LENGTH } from "./providers/translateTypes"

/**
 * Approximate height of a popup window's title bar, which is above its
 * content. Subtracted so that the content starts where the card was.
 */
const WINDOW_TITLE_BAR_HEIGHT = 28

/*
 * The page's client coordinates (e.g. getBoundingClientRect, innerHeight)
 * are in CSS pixels of the layout viewport; the window's own coordinates
 * (screenX, outerHeight) and the window bounds are in screen pixels.
 * - The browser zoom scales CSS pixels on the screen. It comes from the
 *   service worker: the page cannot tell it from the display scale.
 * - A pinch zoom scales and moves the visual viewport over the layout
 *   viewport, which the browser zoom does not tell.
 */
let zoom = 1

/** Reads the zoom of this tab; the last one is used until it resolves. */
async function updateZoom(): Promise<number> {
  try {
    const z = await Ipc.getZoom()
    if (typeof z === "number" && z > 0) zoom = z
  } catch {
    // Keep the last one.
  }
  return zoom
}

// Screen y of the page's top edge: the browser UI is above it.
const pageTop = (): number =>
  window.screenY + window.outerHeight - window.innerHeight * zoom

/** Screen point of a point in the page's client coordinates. */
const toScreen = (x: number, y: number) => {
  const vv = window.visualViewport
  const scale = zoom * (vv?.scale ?? 1)
  return {
    x: window.screenX + (x - (vv?.offsetLeft ?? 0)) * scale,
    y: pageTop() + (y - (vv?.offsetTop ?? 0)) * scale,
  }
}

/** What the window shows, for the command and the selected text. */
const toWindowInput = (command: HoverCardCommand, text: string) => ({
  commandId: command.id,
  option: command.hoverCardOption,
  title: command.title,
  text,
  pageLang: document.documentElement.lang,
  // Longer text is not translated in the window: no need for its structure.
  blocks: getSelectionBlocks(text, TRANSLATE_MAX_LENGTH),
})

/**
 * Open the hover card window that stays open and follows the selection.
 * Runs in the content script.
 * @param at - Where the window's content starts, in the page's client
 *   coordinates, e.g. the top-left corner of the card it replaces.
 */
export async function openHoverCardWindow(
  command: HoverCardCommand,
  text: string,
  at: { x: number; y: number },
) {
  await updateZoom()
  const screenAt = toScreen(at.x, at.y)
  return Ipc.send<OpenHoverCardWindowProps>(
    ServiceWorkerCommand.openHoverCardWindow,
    {
      ...toWindowInput(command, text),
      top: Math.floor(screenAt.y - WINDOW_TITLE_BAR_HEIGHT),
      left: Math.floor(screenAt.x),
      // Restore the size the user set last time, as search popups do.
      width: command.popupOption?.width,
      height: command.popupOption?.height,
    },
  )
}

/*
 * The window opened on hover (see hoverWindow.ts).
 */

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
  const topLeft = toScreen(anchor.left, anchor.top)
  const above = topLeft.y - HOVER_WINDOW_GAP - height
  const top =
    above >= screenTop()
      ? above
      : toScreen(anchor.left, anchor.bottom).y + HOVER_WINDOW_GAP
  return {
    top: Math.floor(top),
    left: Math.floor(topLeft.x),
  }
}

const hoverWindowSize = (command: HoverCardCommand) => ({
  width: command.popupOption?.width ?? HOVER_CARD_WINDOW_WIDTH,
  height: command.popupOption?.height ?? HOVER_CARD_WINDOW_HEIGHT,
})

/**
 * Screen bounds where the window is placed for the anchor, before the
 * service worker reports where it actually is.
 */
export function hoverWindowBounds(
  command: HoverCardCommand,
  anchor: DOMRect,
): WindowBounds {
  const size = hoverWindowSize(command)
  return { ...size, ...hoverWindowPosition(anchor, size.height) }
}

/**
 * Whether a point on the screen is on the window or near it, within
 * HOVER_WINDOW_MARGIN.
 */
export function isNearWindow(
  bounds: WindowBounds,
  screenX: number,
  screenY: number,
  margin = HOVER_WINDOW_MARGIN,
): boolean {
  return (
    screenX >= bounds.left - margin &&
    screenX <= bounds.left + bounds.width + margin &&
    screenY >= bounds.top - margin &&
    screenY <= bounds.top + bounds.height + margin
  )
}

/**
 * Shows the window for the menu item (the anchor), placed next to it.
 * @param ownerId - Identifies the menu item; see HoverWindowState.
 */
export async function showHoverWindow(
  command: HoverCardCommand,
  text: string,
  anchor: DOMRect,
  ownerId: string,
) {
  await updateZoom()
  return Ipc.send<ShowHoverWindowProps>(ServiceWorkerCommand.showHoverWindow, {
    ...toWindowInput(command, text),
    ownerId,
    ...hoverWindowBounds(command, anchor),
  })
}

/**
 * Closes the window at once, when the menu item shows it.
 * @param reason - Why it closes, for the debug log.
 */
export function hideHoverWindow(ownerId: string, reason: string) {
  return Ipc.send<HideHoverWindowProps>(ServiceWorkerCommand.hideHoverWindow, {
    ownerId,
    reason,
  })
}

/** The pointer entered or left the menu item or the window. */
export function reportHoverWindowPointer(
  target: HoverWindowPointerTarget,
  inside: boolean,
) {
  return Ipc.send<HoverWindowPointerProps>(
    ServiceWorkerCommand.hoverWindowPointer,
    { target, inside },
  )
}

export function moveHoverWindow(command: HoverCardCommand, anchor: DOMRect) {
  const { top, left } = hoverWindowPosition(
    anchor,
    hoverWindowSize(command).height,
  )
  return Ipc.send<MoveHoverWindowProps>(ServiceWorkerCommand.moveHoverWindow, {
    top,
    left,
  })
}
