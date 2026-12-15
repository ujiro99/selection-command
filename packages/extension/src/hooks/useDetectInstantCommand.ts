import { useEffect, useRef } from "react"
import { useUserSettings } from "@/hooks/useSettings"
import { useSelectContext } from "@/hooks/useSelectContext"
import { useCommandExecutor } from "@/hooks/useCommandExecutor"
import { isEmpty, isModifierPressed } from "@/lib/utils"

/**
 * Hook to detect and execute instant command when modifier key + text selection occurs
 */
export function useDetectInstantCommand() {
  const { userSettings: settings } = useUserSettings()
  const { selectionText, target } = useSelectContext()
  const { executeCommand } = useCommandExecutor()

  const {
    enabled = false,
    commandId,
    modifierKey,
  } = settings.instantCommand ?? {}
  const command = settings.commands?.find((cmd) => cmd.id === commandId)

  // Keep the latest values in a ref so the listener is registered only when
  // the settings change, not on every selection change.
  const latestRef = useRef({ selectionText, target, executeCommand })
  latestRef.current = { selectionText, target, executeCommand }

  useEffect(() => {
    if (!enabled || !command || !modifierKey) return

    const handleMouseUp = (event: MouseEvent) => {
      if (!isModifierPressed(modifierKey, event)) return

      const { selectionText, target, executeCommand } = latestRef.current
      if (isEmpty(selectionText)) return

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
  }, [enabled, command, modifierKey])
}
