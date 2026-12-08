import { createContext, useContext } from "react"
import { SIDE, ALIGN } from "@/const"

export type ContextType = {
  isPreview?: boolean
  inTransition?: boolean
  inOnboarding?: boolean
  side: SIDE
  align: ALIGN
  hasIconColor?: boolean
  /**
   * Treat the pointer as having left the popup. Call it when an element under
   * the pointer is removed (e.g. a closed hover card), since no mouseleave
   * fires then and selection detection would stay disabled.
   */
  clearHover?: () => void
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
