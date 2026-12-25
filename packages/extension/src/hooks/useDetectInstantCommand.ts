import { useEffect, useState, type ReactNode } from "react"
import { useSection, useUserSettings } from "@/hooks/useSettings"
import { useSelectContext } from "@/hooks/useSelectContext"
import { keepSidePanelOnClick } from "@/hooks/useSidePanelAutoClose"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import {
  getSelectionElement,
  getSelectionText,
  isSelectionInDisabledArea,
} from "@/services/dom"
import { usesSidePanel } from "@/services/sidePanelPreOpen"
import { execute } from "@/action"
import {
  ExecState,
  INSTANT_COMMAND_DEFAULT_KEY,
  MOUSE,
  NO_MODIFIER_KEY,
  OPEN_MODE,
} from "@/const"
import { getCommandEnabled } from "@/lib/commandEnabled"
import { isCopyCommand, isLinkPopupCommand } from "@/lib/commandGuards"
import {
  isEmpty,
  isModifierPressed,
  isPopup,
  isPopupAllowed,
  isUserEvent,
  sleep,
} from "@/lib/utils"
import type { Command, Point } from "@/types"

/** Delay before the feedback of a finished command shows. */
export const FEEDBACK_DELAY_MS = 100

/** How long the feedback stays once shown. */
export const FEEDBACK_MS = 700

export type InstantCommandFeedback = {
  message: string
  position: Point
}

/** What a command shows in a popup, e.g. the text styles in incognito. */
export type InstantCommandResult = {
  content: ReactNode
  position: Point
  selectionText: string
}

/** Whether the instant command shows its page in the side panel. */
const opensSidePanel = (command: Command): boolean =>
  isLinkPopupCommand(command)
    ? command.linkPopupOption?.openMode === OPEN_MODE.SIDE_PANEL
    : usesSidePanel(command)

/**
 * Hook to detect a text selection made with the mouse, while holding the
 * modifier key if one is set, and execute the instant command on it.
 * Must be used only while the instant command is enabled.
 * Returns the feedback and the result to show near the mouse, or null.
 * @param feedbackDelay - Delay before they show, in milliseconds.
 */
export function useDetectInstantCommand(
  feedbackDelay: number = FEEDBACK_DELAY_MS,
): {
  feedback: InstantCommandFeedback | null
  result: InstantCommandResult | null
} {
  const { userSettings: settings, pageRule } = useUserSettings()
  // Commands are stored apart from the user settings.
  const { data: commands } = useSection(CACHE_SECTIONS.COMMANDS)
  const { suppressMenu } = useSelectContext()
  const [feedback, setFeedback] = useState<InstantCommandFeedback | null>(null)
  // The feedback on the screen, which follows the one above after the delay.
  const [shown, setShown] = useState<InstantCommandFeedback | null>(null)

  const [result, setResult] = useState<InstantCommandResult | null>(null)

  const { commandId, modifierKey = INSTANT_COMMAND_DEFAULT_KEY } =
    settings.instantCommand ?? {}
  const command = commands?.find((cmd) => cmd.id === commandId)
  // Follow the page rule that disables the menu on this page.
  const allowed = isPopupAllowed(pageRule)

  useEffect(() => {
    if (!allowed || !command) return

    const withoutModifier = modifierKey === NO_MODIFIER_KEY

    // Whether the selection changed since the button was pressed. A mere click
    // while text is selected, e.g. a Ctrl + click on a button, must not run the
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
      // A double or triple click step of a page action selects text too.
      if (!isUserEvent(event)) return
      if (isPopup(event.target as Element)) return
      if (!withoutModifier && !isModifierPressed(modifierKey, event)) return

      // Read the selection now: the context state follows selectionchange
      // and may still hold an earlier selection.
      const selectionText = getSelectionText()
      if (isEmpty(selectionText)) return
      // The page opted out of the menu here, and of the command with it.
      if (isSelectionInDisabledArea()) return

      if (!selectionChanged && selectionText === textOnMouseDown) return
      // Skip what the menu shows as disabled, e.g. a page action for another
      // page. The menu stays available, and tells the reason. The same goes
      // for a command that only the Ctrl + click on the menu can run.
      const { enabled, secondaryOnly } = getCommandEnabled(
        command,
        location.href,
        selectionText,
      )
      if (!enabled || secondaryOnly) return

      const position = { x: event.clientX, y: event.clientY }
      // With a modifier key, the command runs instead of the menu. Without
      // one it runs on every selection, so the menu must stay available.
      if (!withoutModifier) suppressMenu(selectionText)
      if (opensSidePanel(command)) keepSidePanelOnClick()
      // Call the action directly: useCommandExecutor ignores a command while
      // the last one runs, which would drop the paragraph of a triple click
      // after the word of its double click.
      execute({
        command,
        position,
        selectionText,
        target: getSelectionElement(),
        trigger: "instant_command",
        changeState: (state, message) => {
          if (state !== ExecState.SUCCESS || !message) return
          if (isCopyCommand(command)) setFeedback({ message, position })
        },
      })
        .then(async (content?: ReactNode) => {
          if (content == null) return
          await sleep(feedbackDelay)
          // Another selection was made in the meantime.
          if (getSelectionText() !== selectionText) return
          setResult({ content, position, selectionText })
        })
        .catch((e) => console.error("Failed to run the instant command", e))
    }

    // Listen in the capture phase: the page, or SelectAnchor while the button
    // is held, may stop the propagation of the mouse events.
    window.addEventListener("mousedown", handleMouseDown, true)
    document.addEventListener("selectionchange", handleSelectionChange)
    window.addEventListener("mouseup", handleMouseUp, true)
    return () => {
      window.removeEventListener("mousedown", handleMouseDown, true)
      document.removeEventListener("selectionchange", handleSelectionChange)
      window.removeEventListener("mouseup", handleMouseUp, true)
    }
  }, [allowed, command, modifierKey, suppressMenu, feedbackDelay])

  // The result stays until the selection changes.
  useEffect(() => {
    if (result == null) return
    const onSelectionChange = () => {
      if (getSelectionText() !== result.selectionText) setResult(null)
    }
    document.addEventListener("selectionchange", onSelectionChange)
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange)
    }
  }, [result])

  useEffect(() => {
    if (feedback == null) return
    const showTimer = window.setTimeout(() => setShown(feedback), feedbackDelay)
    const hideTimer = window.setTimeout(() => {
      setShown(null)
      // Forget it, or a later change of the delay would show it again.
      setFeedback(null)
    }, feedbackDelay + FEEDBACK_MS)
    return () => {
      window.clearTimeout(showTimer)
      window.clearTimeout(hideTimer)
    }
  }, [feedback, feedbackDelay])

  return { feedback: shown, result }
}
