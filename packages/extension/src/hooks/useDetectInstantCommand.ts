import { useEffect, useRef, useState } from "react"
import { useSection, useUserSettings } from "@/hooks/useSettings"
import { useSelectContext } from "@/hooks/useSelectContext"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { getSelectionText } from "@/services/dom"
import { execute } from "@/action"
import { ExecState, MOUSE, NO_MODIFIER_KEY, POPUP_ENABLED } from "@/const"
import { isCopyCommand } from "@/lib/commandGuards"
import { isEmpty, isModifierPressed, isPopup } from "@/lib/utils"
import type { Point } from "@/types"

/** Delay before the feedback of a finished command shows. */
export const FEEDBACK_DELAY_MS = 100

/** How long the feedback stays once shown. */
export const FEEDBACK_MS = 700

export type InstantCommandFeedback = {
  message: string
  position: Point
}

/**
 * Hook to detect a text selection made with the mouse, while holding the
 * modifier key if one is set, and execute the instant command on it.
 * Returns the feedback to show near the mouse, or null.
 * @param feedbackDelay - Delay before the feedback shows, in milliseconds.
 */
export function useDetectInstantCommand(
  feedbackDelay: number = FEEDBACK_DELAY_MS,
): InstantCommandFeedback | null {
  const { userSettings: settings, pageRule } = useUserSettings()
  // Commands are stored apart from the user settings.
  const { data: commands } = useSection(CACHE_SECTIONS.COMMANDS)
  const { target, suppressMenu } = useSelectContext()
  const [feedback, setFeedback] = useState<InstantCommandFeedback | null>(null)
  // The feedback on the screen, which follows the one above after the delay.
  const [shown, setShown] = useState<InstantCommandFeedback | null>(null)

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
  const latestRef = useRef({ target, suppressMenu })
  latestRef.current = { target, suppressMenu }

  useEffect(() => {
    if (!enabled || !allowed || !command || !modifierKey) return

    // Whether the selection changed since the button was pressed. Without a
    // modifier key, a mere click while text is selected must not run the
    // command. The text is compared too, as selectionchange is asynchronous.
    let selectionChanged = false
    let textOnMouseDown = ""

    const handleMouseDown = () => {
      selectionChanged = false
      textOnMouseDown = getSelectionText()
    }

    const handleSelectionChange = () => {
      selectionChanged = true
    }

    const handleMouseUp = (event: MouseEvent) => {
      if (event.button !== MOUSE.LEFT) return
      if (isPopup(event.target as Element)) return

      // Read the selection now: the context state follows selectionchange
      // and may still hold an earlier selection.
      const selectionText = getSelectionText()
      if (isEmpty(selectionText)) return

      if (modifierKey === NO_MODIFIER_KEY) {
        if (!selectionChanged && selectionText === textOnMouseDown) return
      } else if (!isModifierPressed(modifierKey, event)) {
        return
      }

      const { target, suppressMenu } = latestRef.current
      const position = { x: event.clientX, y: event.clientY }
      // With a modifier key, the command runs instead of the menu. Without
      // one it runs on every selection, so the menu must stay available.
      if (modifierKey !== NO_MODIFIER_KEY) suppressMenu(selectionText)
      // Call the action directly: useCommandExecutor ignores a command while
      // the last one runs, which would drop the paragraph of a triple click
      // after the word of its double click.
      execute({
        command,
        position,
        selectionText,
        target,
        changeState: (state, message) => {
          if (state !== ExecState.SUCCESS || !message) return
          if (isCopyCommand(command)) setFeedback({ message, position })
        },
      }).catch((e) => console.error("Failed to run the instant command", e))
    }

    window.addEventListener("mousedown", handleMouseDown, true)
    document.addEventListener("selectionchange", handleSelectionChange)
    // Listen to mouseup to detect selection completion
    window.addEventListener("mouseup", handleMouseUp)
    return () => {
      window.removeEventListener("mousedown", handleMouseDown, true)
      document.removeEventListener("selectionchange", handleSelectionChange)
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [enabled, allowed, command, modifierKey])

  useEffect(() => {
    if (feedback == null) return
    const showTimer = window.setTimeout(() => setShown(feedback), feedbackDelay)
    const hideTimer = window.setTimeout(
      () => setShown(null),
      feedbackDelay + FEEDBACK_MS,
    )
    return () => {
      window.clearTimeout(showTimer)
      window.clearTimeout(hideTimer)
    }
  }, [feedback, feedbackDelay])

  return shown
}
