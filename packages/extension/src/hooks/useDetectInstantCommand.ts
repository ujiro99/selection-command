import { useEffect, useRef } from "react"
import { useSection, useUserSettings } from "@/hooks/useSettings"
import { useSelectContext } from "@/hooks/useSelectContext"
import { useCommandExecutor } from "@/hooks/useCommandExecutor"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { getSelectionText } from "@/services/dom"
import { POPUP_ENABLED } from "@/const"
import { isEmpty, isModifierPressed } from "@/lib/utils"

/**
 * Hook to detect and execute instant command when modifier key + text selection occurs
 */
export function useDetectInstantCommand() {
  const { userSettings: settings, pageRule } = useUserSettings()
  // Commands are stored apart from the user settings.
  const { data: commands } = useSection(CACHE_SECTIONS.COMMANDS)
  const { target, suppressMenu } = useSelectContext()
  const { executeCommand } = useCommandExecutor()

  const {
    enabled = false,
    commandId,
    modifierKey,
  } = settings.instantCommand ?? {}
  const command = commands?.find((cmd) => cmd.id === commandId)
  // Follow the page rule that disables the menu on this page.
  const allowed =
    pageRule == null || pageRule.popupEnabled === POPUP_ENABLED.ENABLE

  // Keep the latest values in a ref so the listener is registered only when
  // the settings change, not on every render.
  const latestRef = useRef({ target, suppressMenu, executeCommand })
  latestRef.current = { target, suppressMenu, executeCommand }

  useEffect(() => {
    if (!enabled || !allowed || !command || !modifierKey) return

    const handleMouseUp = (event: MouseEvent) => {
      if (!isModifierPressed(modifierKey, event)) return

      // Read the selection now: the context state follows selectionchange
      // and may still hold an earlier selection.
      const selectionText = getSelectionText()
      if (isEmpty(selectionText)) return

      const { target, suppressMenu, executeCommand } = latestRef.current
      // The command runs instead of the menu.
      suppressMenu(selectionText)
      executeCommand({
        command,
        position: { x: event.clientX, y: event.clientY },
        selectionText,
        target,
      })
    }

    // Listen to mouseup to detect selection completion with modifier key
    window.addEventListener("mouseup", handleMouseUp)
    return () => {
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [enabled, allowed, command, modifierKey])
}
