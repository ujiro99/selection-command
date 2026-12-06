import type { SelectionCommand, PageActionOption } from "@/types"
import {
  isSearchCommand,
  isPageActionCommand,
  isAiPromptCommand,
} from "@/lib/commandGuards"

/**
 * Returns true when the current form values differ from the saved command,
 * ignoring pageActionOption.openMode and clearFirstInput (which represent
 * user preferences, not the command's core behavior).
 */
export function hasCommandChanged(
  command: SelectionCommand,
  currentSearchUrl: string,
  currentPageActionOption: Partial<PageActionOption> | null | undefined,
  currentAiPromptPrompt: string,
): boolean {
  if (isSearchCommand(command)) {
    return currentSearchUrl !== command.searchUrl
  }
  if (isPageActionCommand(command)) {
    const {
      openMode: _a,
      clearFirstInput: _c,
      ...pao
    } = currentPageActionOption ?? {}
    const {
      openMode: _b,
      clearFirstInput: _d,
      ...cmdPao
    } = command.pageActionOption
    // Treat an empty variable list the same as an absent one so a no-op edit isn't flagged as a change.
    const normalizeVariables = <T extends { userVariables?: unknown[] }>(
      opt: T,
    ) => ({
      ...opt,
      userVariables: opt.userVariables?.length ? opt.userVariables : undefined,
    })
    return (
      JSON.stringify(normalizeVariables(pao)) !==
      JSON.stringify(normalizeVariables(cmdPao))
    )
  }
  if (isAiPromptCommand(command)) {
    return currentAiPromptPrompt !== command.aiPromptOption.prompt
  }
  return false
}
