import { createContext, useContext } from "react"
import { SIDE, ALIGN } from "@/const"
import type { ResolvedCommand } from "@/hooks/useSettingsWithImageCache"
import type { CommandInputMode } from "@/services/visualSearch/types"

export type ContextType = {
  isPreview?: boolean
  inTransition?: boolean
  inOnboarding?: boolean
  /** Unsaved commands to show in the menu besides the user's own. */
  extraCommands?: ResolvedCommand[]
  side: SIDE
  align: ALIGN
  hasIconColor?: boolean
  /**
   * Input capability for filtering commands shown in Menu.
   * Defaults to "text" so existing text-selection popups behave identically.
   */
  inputMode?: CommandInputMode
  /** Capture cache ID when inputMode === "region". */
  captureId?: string
  /** Optional callback invoked after a region command is clicked. */
  onCommandExecuted?: () => void
  /**
   * Keep the popup open as if hovered, e.g. while a window opened from an
   * item on hover is shown: the pointer leaves the page on the way to it.
   * Each key holds it until released with false.
   */
  holdOpen?: (key: string, hold: boolean) => void
}

export const popupContext = createContext<ContextType>({} as ContextType)

export const usePopupContext = () => {
  return useContext(popupContext)
}
