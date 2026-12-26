import { useEffect, useRef } from "react"
import { MOUSE } from "@/const"
import { isPopup, isPointerOnPopup } from "@/lib/utils"

/**
 * Dismisses a result shown on the page once the user leaves it: when the
 * selection changes, or on a click on the page. Not while the pointer is on
 * the result, so that its text can be selected and copied.
 * @param active - Whether a result is shown.
 */
export function useDismissResult(
  active: boolean,
  { onSelectionChange, onClickPage }: DismissHandlers,
) {
  // The latest handlers, so that new ones do not add the listeners again.
  const handlers = useRef({ onSelectionChange, onClickPage })
  handlers.current = { onSelectionChange, onClickPage }

  useEffect(() => {
    if (!active) return
    const handleSelectionChange = () => {
      if (!isPointerOnPopup()) handlers.current.onSelectionChange()
    }
    // A click in the result may have cleared the selection already, so a
    // click on the page would not change it any more.
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== MOUSE.LEFT || isPopup(e.target as Element)) return
      handlers.current.onClickPage()
    }
    document.addEventListener("selectionchange", handleSelectionChange)
    document.addEventListener("mousedown", handleMouseDown, true)
    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange)
      document.removeEventListener("mousedown", handleMouseDown, true)
    }
  }, [active])
}

type DismissHandlers = {
  onSelectionChange: () => void
  onClickPage: () => void
}
