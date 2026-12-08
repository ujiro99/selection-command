import { useCallback, useEffect, useRef, useState } from "react"
import {
  isPictureInPictureSupported,
  openPictureInPicture,
} from "@/services/hoverCard/pictureInPicture"

const updateCurrentWindow = async (info: chrome.windows.UpdateInfo) => {
  const current = await chrome.windows.getCurrent()
  if (current.id != null) await chrome.windows.update(current.id, info)
}

// Wait until the user stops resizing before saving the size.
const RESIZE_SAVE_DELAY_MS = 500

type Size = { width: number; height: number }

/**
 * Moves the hover card window into a Picture-in-Picture window.
 *
 * - enter: opens the PiP window and minimizes this window, which must stay
 *   open because a PiP window never outlives the page that opened it.
 * - Closing the PiP window closes this window too, as the user is done with
 *   it; the window then stops following the selection.
 *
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
  const supported = isPictureInPictureSupported()

  const enter = useCallback(async () => {
    if (pipWindow != null) return
    const pip = await openPictureInPicture(
      saved ?? { width: window.innerWidth, height: window.innerHeight },
      title ?? document.title,
    )
    pip.addEventListener(
      "pagehide",
      () => {
        setPipWindow(null)
        window.close()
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

  // Keep the title of the PiP window in step with the command.
  useEffect(() => {
    if (pipWindow != null && title) pipWindow.document.title = title
  }, [pipWindow, title])

  return { supported, pipWindow, enter }
}
