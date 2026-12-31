import { useState, ReactNode, useEffect, useCallback, useRef } from "react"
import { Ipc, TabCommand } from "@/services/ipc"
import { getSelectionText } from "@/services/dom"
import { recordSelectionActivity } from "@/services/selectionActivity"
import { ContextType, selectContext } from "@/hooks/useSelectContext"

export const SelectContextProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const [selectionText, _setSelectionText] = useState("")
  const [target, setTarget] = useState<Element | null>(null)
  const [detectSelectionEnabled, setDetectSelectionEnabled] = useState(true)
  const selectionRef = useRef("")
  const [menuSuppressedText, setMenuSuppressedText] = useState<string | null>(
    null,
  )

  const setSelectionText = useCallback((text: string) => {
    _setSelectionText(text)
    selectionRef.current = text
    // The menu may open again once the selection changes. Selecting the same
    // text again clears the selection first.
    setMenuSuppressedText((prev) => (prev === text ? prev : null))
  }, [])

  useEffect(() => {
    const onSelectionchange = () => {
      if (!detectSelectionEnabled) return
      const text = getSelectionText()
      setSelectionText(text)
      if (text) recordSelectionActivity("selectedAt")
    }

    document.addEventListener("selectionchange", onSelectionchange)
    return () => {
      document.removeEventListener("selectionchange", onSelectionchange)
    }
  }, [detectSelectionEnabled, setSelectionText])

  useEffect(() => {
    return Ipc.addListener(
      TabCommand.getSelection,
      (_param, _sender, response) => {
        response(selectionRef.current)
        return true
      },
    )
  }, [])

  const value: ContextType = {
    selectionText,
    setSelectionText,
    target,
    setTarget,
    setDetectSelectionEnabled,
    menuSuppressedText,
    suppressMenu: setMenuSuppressedText,
  }

  return (
    <selectContext.Provider value={value}>{children}</selectContext.Provider>
  )
}
