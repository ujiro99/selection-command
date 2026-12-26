import { useEffect } from "react"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { useTabContext } from "./useTabContext"
import { useUserSettings } from "./useSettings"

// Whether the click being dispatched must leave the side panel open.
let keepsOpen = false

/**
 * Keep the side panel open on the click that follows the current mouseup.
 * For a command run on mouseup that shows its page in the side panel: the
 * click would close it at once. The browser dispatches both events in one
 * task, so the timer runs after the click, if any.
 */
export function keepSidePanelOnClick() {
  keepsOpen = true
  window.setTimeout(() => {
    keepsOpen = false
  }, 0)
}

export function useSidePanelAutoClose() {
  const { tabId } = useTabContext()
  const { userSettings } = useUserSettings()

  useEffect(() => {
    if (tabId == null) return

    let cleanupClickListener: (() => void) | undefined

    const setup = (data: ServiceWorkerData) => {
      cleanupClickListener?.()
      cleanupClickListener = undefined

      const tab = data.sidePanelTabs.find((t) => t.tabId === tabId)
      if (!tab) return

      const autoHideEnabled = tab.isLinkCommand
        ? userSettings?.linkCommand?.sidePanelAutoHide
        : userSettings?.windowOption?.sidePanelAutoHide

      if (!autoHideEnabled) return

      const close = () => {
        if (keepsOpen) return
        Ipc.send(ServiceWorkerCommand.closeSidePanel)
      }
      window.addEventListener("click", close)
      cleanupClickListener = () => window.removeEventListener("click", close)
    }

    setup(ServiceWorkerData.get())
    const unwatch = ServiceWorkerData.watch((newVal) => setup(newVal))

    return () => {
      cleanupClickListener?.()
      unwatch()
    }
  }, [tabId, userSettings])
}
