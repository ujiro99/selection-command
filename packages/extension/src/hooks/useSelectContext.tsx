import { createContext, useContext } from "react"

export type ContextType = {
  selectionText: string
  setSelectionText: (text: string) => void
  target: Element | null
  setTarget: (elm: Element | null) => void
  setDetectSelectionEnabled: (enabled: boolean) => void
  // Selection text the menu must not open for (e.g. an instant command ran
  // on it). Cleared when the selection changes.
  menuSuppressedText: string | null
  suppressMenu: (text: string) => void
}

export const selectContext = createContext<ContextType>({} as ContextType)

export const useSelectContext = () => {
  return useContext(selectContext)
}
