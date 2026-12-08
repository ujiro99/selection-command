import { useCallback, useEffect, useRef, useState } from "react"
import { HoverCardWindowStore } from "@/services/hoverCard/window"
import {
  isPictureInPictureSupported,
  openPictureInPicture,
} from "@/services/hoverCard/pictureInPicture"

const updateCurrentWindow = async (info: chrome.windows.UpdateInfo) => {
  const current = await chrome.windows.getCurrent()
  if (current.id != null) await chrome.windows.update(current.id, info)
}

/**
 * Moves the hover card window into a Picture-in-Picture window.
 *
 * - enter: opens the PiP window and minimizes this window, which must stay
 *   open because a PiP window never outlives the page that opened it.
 * - exit: closes the PiP window and restores this window.
 * - Closing the PiP window with its close button closes this window too, as
 *   the user is done with it; the window then stops following the selection.
 */
export function usePictureInPicture(title: string | undefined) {
  const [pipWindow, setPipWindow] = useState<Window | null>(null)
  // Set by exit(), to tell it from the close button of the PiP window.
  const returning = useRef(false)
  const supported = isPictureInPictureSupported()

  const enter = useCallback(async () => {
    if (pipWindow != null) return
    const pip = await openPictureInPicture(
      { width: window.innerWidth, height: window.innerHeight },
      title ?? document.title,
    )
    returning.current = false
    pip.addEventListener(
      "pagehide",
      () => {
        setPipWindow(null)
        if (returning.current) {
          HoverCardWindowStore.setPictureInPicture(false).catch(console.error)
          updateCurrentWindow({ state: "normal", focused: true }).catch(
            console.error,
          )
        } else {
          window.close()
        }
      },
      { once: true },
    )
    setPipWindow(pip)
    await Promise.all([
      HoverCardWindowStore.setPictureInPicture(true),
      updateCurrentWindow({ state: "minimized" }),
    ])
  }, [pipWindow, title])

  const exit = useCallback(() => {
    if (pipWindow == null) return
    returning.current = true
    pipWindow.close()
  }, [pipWindow])

  // Keep the title of the PiP window in step with the command.
  useEffect(() => {
    if (pipWindow != null && title) pipWindow.document.title = title
  }, [pipWindow, title])

  return { supported, pipWindow, enter, exit }
}
