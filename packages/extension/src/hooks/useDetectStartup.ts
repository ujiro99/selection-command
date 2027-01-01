import { useState, useEffect, useRef } from "react"
import type { PopupProps } from "@/components/Popup"
import { useUserSettings } from "@/hooks/useSettings"
import { useLeftClickHold } from "@/hooks/useLeftClickHold"
import { useSelectContext } from "@/hooks/useSelectContext"
import { STARTUP_METHOD, KEYBOARD } from "@/const"
import { VISUAL_SEARCH_LOCAL_START_EVENT } from "@/action/visualSearch"
import { Ipc, TabCommand } from "@/services/ipc"
import { isEmpty, isPopupAllowed } from "@/lib/utils"

type Props = PopupProps & {
  isHover?: boolean
}

export function useDetectStartup(props: Props) {
  const { positionElm, isPreview, isHover } = props
  const { selectionText, menuSuppressedText } = useSelectContext()
  const [hide, setHide] = useState(false)
  const { userSettings: settings, pageRule } = useUserSettings()
  const { method, leftClickHoldParam } = settings.startupMethod || {}

  let visible = !isEmpty(selectionText) && positionElm != null
  visible = visible && isPopupAllowed(pageRule)
  visible = visible && !hide
  visible = visible && selectionText !== menuSuppressedText
  visible = visible || isPreview === true

  useEffect(() => {
    return Ipc.addListener(TabCommand.closeMenu, () => {
      setHide(true)
      return false
    })
  }, [])

  // Dismiss any open selection popup before Visual Search captures its
  // full-viewport snapshot so the popup never appears in the screenshot.
  useEffect(() => {
    const onVisualSearchStart = () => setHide(true)
    window.addEventListener(
      VISUAL_SEARCH_LOCAL_START_EVENT,
      onVisualSearchStart,
    )
    return () =>
      window.removeEventListener(
        VISUAL_SEARCH_LOCAL_START_EVENT,
        onVisualSearchStart,
      )
  }, [])

  useEffect(() => {
    setHide(false)
  }, [selectionText])

  const detectKey = useKeyboard(props)
  if (method === STARTUP_METHOD.KEYBOARD) {
    visible = visible && detectKey
  }

  const { detectHold } = useLeftClickHold({
    enable:
      method === STARTUP_METHOD.LEFT_CLICK_HOLD && !isEmpty(selectionText),
    holdDuration: leftClickHoldParam ?? 200,
  })
  if (method === STARTUP_METHOD.LEFT_CLICK_HOLD) {
    visible = visible && detectHold
  }

  visible = visible || isHover === true

  // Esc closes the menu while it is shown, until the selection changes.
  // Only while shown: hiding it otherwise would keep it from showing,
  // e.g. on the key of the keyboard startup method.
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  useEffect(() => {
    if (isPreview) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing && visibleRef.current) {
        setHide(true)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [isPreview])

  const isContextMenu = method === STARTUP_METHOD.CONTEXT_MENU
  const isKeyboard = method === STARTUP_METHOD.KEYBOARD
  const isLeftClickHold = method === STARTUP_METHOD.LEFT_CLICK_HOLD

  return { visible, isContextMenu, isKeyboard, isLeftClickHold }
}

export function useKeyboard(_: Props) {
  const { userSettings: settings } = useUserSettings()
  const { selectionText } = useSelectContext()
  const [detectKey, setDetectKey] = useState(false)
  const { method, keyboardParam } = settings.startupMethod || {}

  useEffect(() => {
    setDetectKey(false)
  }, [selectionText])

  useEffect(() => {
    if (method !== STARTUP_METHOD.KEYBOARD) {
      return
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === keyboardParam) {
        setDetectKey((prev) => !prev)
      }
      // for Mac
      if (keyboardParam === KEYBOARD.CTRL && event.key === KEYBOARD.META) {
        setDetectKey((prev) => !prev)
      }
    }
    window.addEventListener("keyup", handleKeyUp)
    return () => {
      window.removeEventListener("keyup", handleKeyUp)
    }
  }, [method, keyboardParam])

  return detectKey
}
