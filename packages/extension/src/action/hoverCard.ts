import type { ExecuteCommandParams } from "@/types"
import { isHoverCardCommand } from "@/lib/commandGuards"
import { isIncognito } from "@/lib/commandEnabled"
import { openHoverCardWindow } from "@/services/hoverCard/openWindow"

/**
 * Entry point for HOVER_CARD commands executed without hovering, e.g. from
 * the context menu or a shortcut key. There is no menu item to attach a
 * card to, so the window that stays open is shown at once, where the
 * selection is. The menu item handles hover by itself.
 */
export const HoverCard = {
  async execute({ command, selectionText, position }: ExecuteCommandParams) {
    if (!isHoverCardCommand(command)) return
    // Not in incognito, where the window would show the selection in a
    // normal window (see getCommandEnabled).
    if (isIncognito()) return
    await openHoverCardWindow(command, selectionText, {
      x: position?.x ?? 0,
      y: position?.y ?? 0,
    })
  },
}
