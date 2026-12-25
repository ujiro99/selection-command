import { useState, ReactNode, useEffect, useCallback, useRef } from "react"
import { Ipc, TabCommand } from "@/services/ipc"
import { getSelectionText } from "@/services/dom"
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
  }, [])

  useEffect(() => {
    const onSelectionchange = () => {
      if (!detectSelectionEnabled) return
      setSelectionText(getSelectionText())
    }

    document.addEventListener("selectionchange", onSelectionchange)
    return () => {
      document.removeEventListener("selectionchange", onSelectionchange)
    }
  }, [detectSelectionEnabled, setSelectionText])

  // A new press starts a new selection, so the menu may open again.
  useEffect(() => {
    if (menuSuppressedText == null) return
    const onMouseDown = () => setMenuSuppressedText(null)
    window.addEventListener("mousedown", onMouseDown)
    return () => {
      window.removeEventListener("mousedown", onMouseDown)
    }
  }, [menuSuppressedText])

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
