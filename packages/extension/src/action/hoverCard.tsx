import type { ExecuteCommandParams } from "@/types"
import { asHoverCardCommand } from "@/lib/commandGuards"
import { isIncognito } from "@/lib/commandEnabled"
import { openHoverCardWindow } from "@/services/hoverCard/openWindow"
import { readSelection } from "@/services/hoverCard/selectionBlocks"
import { HoverCardResult } from "@/components/hoverCard/HoverCardResult"

/**
 * Entry point for HOVER_CARD commands executed without hovering, e.g. from
 * the context menu or a shortcut key. There is no menu item to attach a
 * card to, so the window that stays open is shown at once, where the
 * selection is. The menu item handles hover by itself.
 * In incognito, where that window would open as a normal window, the result
 * is returned to be shown in the result popup on the page, also for a click
 * on the menu item.
 */
export const HoverCard = {
  async execute({ command, selectionText, position }: ExecuteCommandParams) {
    const hoverCardCommand = asHoverCardCommand(command)
    if (hoverCardCommand == null) return
    if (isIncognito()) {
      const { hoverCardOption } = hoverCardCommand
      return (
        <HoverCardResult
          // Words selected in incognito are not sent to the dictionary site:
          // they are translated as any other text.
          option={{ ...hoverCardOption, wordLookup: false }}
          selection={readSelection(selectionText, hoverCardOption.provider)}
        />
      )
    }
    await openHoverCardWindow(hoverCardCommand, selectionText, {
      x: position?.x ?? 0,
      y: position?.y ?? 0,
    })
  },
}
