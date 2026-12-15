import { useDetectInstantCommand } from "@/hooks/useDetectInstantCommand"

/**
 * Detects modifier key + text selection and executes the instant command.
 * Must be rendered inside SelectContextProvider to read the selection.
 */
export function InstantCommandDetector() {
  useDetectInstantCommand()
  return null
}
