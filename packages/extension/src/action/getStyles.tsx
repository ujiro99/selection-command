import type { ExecuteCommandParams } from "@/types"
import { TextStyle } from "@/components/result/TextStyle"
import { asHoverCardCommand } from "@/lib/commandGuards"
import { isIncognito } from "@/lib/commandEnabled"
import { openHoverCardWindow } from "@/services/hoverCard/openWindow"
import { getFontCSS } from "@/services/textStyle/fontStyle"

/**
 * Entry point for "Get Text Styles" commands executed without hovering,
 * e.g. from the context menu or a shortcut key. They run as a hover card
 * (#629): the window that stays open is shown at once, as for HOVER_CARD
 * commands. In incognito, where that window cannot open, the styles are
 * shown in the result popup by the menu item, as before.
 */
export const GetStyles = {
  async execute({
    command,
    selectionText,
    position,
    target,
  }: ExecuteCommandParams) {
    const hoverCardCommand = asHoverCardCommand(command)
    if (hoverCardCommand != null && !isIncognito()) {
      await openHoverCardWindow(hoverCardCommand, selectionText, {
        x: position?.x ?? 0,
        y: position?.y ?? 0,
      })
      return
    }

    if (!target) {
      return
    }
    return <TextStyle styles={getFontCSS(target)} />
  },
}
