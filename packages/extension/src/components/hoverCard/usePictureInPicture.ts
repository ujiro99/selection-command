import { useCallback, useEffect, useRef, useState } from "react"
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
// Wait until the user stops resizing before saving the size.
const RESIZE_SAVE_DELAY_MS = 500

type Size = { width: number; height: number }

/**
 * @param saved - Size the user set last time; the PiP window opens with it.
 * @param onResize - Called with the size once the user resized it.
 */
export function usePictureInPicture(
  title: string | undefined,
  saved?: Size,
  onResize?: (size: Size) => void,
) {
  const [pipWindow, setPipWindow] = useState<Window | null>(null)
  const onResizeRef = useRef(onResize)
  onResizeRef.current = onResize
  // Set by exit(), to tell it from the close button of the PiP window.
  const returning = useRef(false)
  const supported = isPictureInPictureSupported()

  const enter = useCallback(async () => {
    if (pipWindow != null) return
    const pip = await openPictureInPicture(
      saved ?? { width: window.innerWidth, height: window.innerHeight },
      title ?? document.title,
    )
    returning.current = false
    pip.addEventListener(
      "pagehide",
      () => {
        setPipWindow(null)
        if (returning.current) {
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
    await updateCurrentWindow({ state: "minimized" })
  }, [pipWindow, title, saved])

  // Save the size the user sets.
  useEffect(() => {
    if (pipWindow == null) return
    let timer = 0
    const onPipResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        onResizeRef.current?.({
          width: pipWindow.innerWidth,
          height: pipWindow.innerHeight,
        })
      }, RESIZE_SAVE_DELAY_MS)
    }
    pipWindow.addEventListener("resize", onPipResize)
    return () => {
      window.clearTimeout(timer)
      pipWindow.removeEventListener("resize", onPipResize)
    }
  }, [pipWindow])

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
