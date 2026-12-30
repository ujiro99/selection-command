import "./App.css"

import { useState, useEffect } from "react"
import { toast, Toaster } from "sonner"
import { SelectAnchor } from "./SelectAnchor"
import { Popup } from "./Popup"
import { LinkSelector } from "@/components/LinkSelector"
import { PopupControls } from "@/components/PopupControls"
import { PageActionRecorder } from "@/components/pageAction/PageActionRecorder"
import { PageActionRunner } from "@/components/pageAction/PageActionRunner"
import { showReviewRequestToast } from "@/components/ReviewRequestToast"
import { InvisibleItem } from "@/components/menu/InvisibleItem"
import { CommandUpdateConfirmDialog } from "@/components/CommandUpdateConfirmDialog"
import { HoverCardWindowSync } from "@/components/hoverCard/HoverCardWindowSync"
import { RegionSearchController } from "@/components/visualSearch/RegionSearchController"
import { InstantCommandDetector } from "@/components/InstantCommandDetector"
import { PageActionContextProvider } from "@/providers/pageActionContextProvider"
import { SelectContextProvider } from "@/providers/SelectContextProvider"
import { TabContextProvider } from "@/providers/TabContextProvider"
import { Ipc, TabCommand } from "@/services/ipc"
import { Settings } from "@/services/settings/settings"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { useTheme, themeContext } from "@/hooks/useTheme"
import { useUserSettings } from "@/hooks/useSettings"
import { usePageZoom, zoomCompensationContext } from "@/hooks/usePageZoom"
import { NO_MODIFIER_KEY } from "@/const"
import type { ShowToastParam } from "@/types"

ServiceWorkerData.init()

type Props = {
  rootElm: HTMLElement
}

export function App({ rootElm }: Props) {
  const [positionElm, setPositionElm] = useState<Element | null>(null)
  const [menuElm, setMenuElm] = useState<HTMLElement | null>(null)

  // rootElm is the shadow root; useTheme puts the theme attribute on its host.
  const theme = useTheme(rootElm)

  const { userSettings } = useUserSettings()
  const { enabled: instantCommandEnabled, modifierKey } =
    userSettings.instantCommand ?? {}
  // Track the menu element only when the instant command runs along with the
  // menu: each change renders the whole tree again.
  const tracksMenu = instantCommandEnabled && modifierKey === NO_MODIFIER_KEY
  const zoomFactor = usePageZoom(userSettings.followBrowserZoom === false)

  useEffect(() => {
    const handleShowToast = (
      param: ShowToastParam,
      _sender: any,
      response: any,
    ) => {
      toast(param.title, {
        description: param.description,
        duration: 3 * 1000,
        action: param.action
          ? {
              label: param.action,
              onClick: () => {},
            }
          : undefined,
      })
      response(true)
      return true
    }

    return Ipc.addListener<ShowToastParam>(
      TabCommand.showToast,
      handleShowToast,
    )
  }, [])

  useEffect(() => {
    const handleShowReviewRequest = (_: any, __: any, response: any) => {
      showReviewRequestToast(() => {
        Settings.updateUserStats("hasShownReviewRequest", () => true)
      })
      response(true)
      return true
    }

    return Ipc.addListener(
      TabCommand.showReviewRequest,
      handleShowReviewRequest,
    )
  }, [])

  return (
    <themeContext.Provider value={theme}>
      <TabContextProvider>
        <PageActionContextProvider>
          <SelectContextProvider>
            <SelectAnchor ref={setPositionElm} />
            <zoomCompensationContext.Provider value={1 / zoomFactor}>
              <Popup
                positionElm={positionElm}
                ref={tracksMenu ? setMenuElm : undefined}
              />
              <InvisibleItem positionElm={positionElm} />
            </zoomCompensationContext.Provider>
            <LinkSelector />
            {instantCommandEnabled && (
              <InstantCommandDetector menuElm={menuElm} />
            )}
            <PopupControls />
            <PageActionRunner />
            <PageActionRecorder />
            <CommandUpdateConfirmDialog />
            <HoverCardWindowSync />
            <RegionSearchController />
            <Toaster cssContainer={rootElm} theme={theme} />
          </SelectContextProvider>
        </PageActionContextProvider>
      </TabContextProvider>
    </themeContext.Provider>
  )
}
