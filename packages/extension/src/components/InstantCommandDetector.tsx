import { useDetectInstantCommand } from "@/hooks/useDetectInstantCommand"

/**
 * Detects modifier key + text selection and executes the instant command.
 * Must be rendered inside SelectContextProvider to read the selection.
 * App mounts it only while the instant command is enabled.
 */
export function InstantCommandDetector() {
  useDetectInstantCommand()
  return null
}
