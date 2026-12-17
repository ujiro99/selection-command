import { createContext, useContext } from "react"
import { SIDE, ALIGN } from "@/const"
import type { ResolvedCommand } from "@/hooks/useSettingsWithImageCache"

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
