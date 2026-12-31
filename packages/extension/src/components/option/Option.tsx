import { useState, useEffect, useRef } from "react"
import { Toaster } from "sonner"

import { Settings } from "@/services/settings/settings"
import { scrollToSelector } from "@/lib/utils"
import { VERSION } from "@/const"
import { useTheme, themeContext } from "@/hooks/useTheme"
import { useUserSettings } from "@/hooks/useSettings"
import { usePageZoom, zoomCompensationContext } from "@/hooks/usePageZoom"
import {
  startOptionScreenTracking,
  noteTocClick,
} from "@/services/optionScreenAnalytics"

import { Popup } from "@/components/Popup"
import { SelectContextProvider } from "@/providers/SelectContextProvider"
import { TableOfContents } from "@/components/option/TableOfContents"
import { ImportExport } from "@/components/option/ImportExport"
import { UserSupport } from "@/components/option/UserSupport"
import { DeveloperSupport } from "@/components/option/DeveloperSupport"
import { DevTools } from "@/components/option/DevTools"
import { HubBanner } from "@/components/option/HubBanner"
import { RemoteBanner } from "@/components/option/RemoteBanner"
import { Logo } from "@/components/brand/Logo"
import { HubUserInfo } from "@/components/option/HubUserInfo"
import { SettingForm } from "@/components/option/SettingForm"
import StorageUsage from "@/components/option/StorageUsage"

import css from "./Option.module.css"

/**
 * localStorage key caching the height of the preview menu. The menu is
 * rendered late, so without it the content below shifts on every page load.
 */
const PREVIEW_HEIGHT_CACHE_KEY = "selectionCommand.previewHeight"

const readPreviewHeight = (): number => {
  try {
    const height = Number(localStorage.getItem(PREVIEW_HEIGHT_CACHE_KEY))
    return Number.isFinite(height) ? height : 0
  } catch {
    return 0
  }
}

const writePreviewHeight = (height: number) => {
  try {
    localStorage.setItem(PREVIEW_HEIGHT_CACHE_KEY, `${height}`)
  } catch {
    // The cache only avoids a layout shift, so ignore failures.
  }
}

export function Option() {
  const [previewElm, setPreviewElm] = useState<Element | null>(null)
  const [popupElm, setPopupElm] = useState<Element | null>(null)
  const [popupHeight, setPopupHeight] = useState(readPreviewHeight)
  const hasSentScreenOpenedRef = useRef(false)

  const theme = useTheme(document.documentElement)

  // The preview shows the zoom setting on the zoom of the options page.
  const { userSettings } = useUserSettings()
  const zoomFactor = usePageZoom(userSettings.followBrowserZoom === false)

  useEffect(() => {
    let timer: number | undefined
    const updateHeight = () => {
      if (popupElm == null) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        // Rounded up, since the height varies by a fraction of a pixel while
        // the menu is animating in.
        const height = Math.ceil(popupElm.getBoundingClientRect().height)
        setPopupHeight(height)
        writePreviewHeight(height)
      }, 40)
    }
    Settings.addChangedListener(updateHeight)
    updateHeight()
    return () => {
      window.clearTimeout(timer)
      Settings.removeChangedListener(updateHeight)
    }
  }, [popupElm])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onClickMenu(location.hash)
    }, 50)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    // Guard against StrictMode's dev-only double effect invocation, which
    // would otherwise send this event twice per page load.
    if (hasSentScreenOpenedRef.current) return
    hasSentScreenOpenedRef.current = true
    // Tracks the page until it is closed, so there is nothing to clean up.
    void startOptionScreenTracking()
  }, [])

  const onClickMenu = (hash: string) => {
    scrollToSelector(hash)
  }

  const onClickTableOfContents = (hash: string) => {
    noteTocClick(hash.replace(/^#/, ""))
    onClickMenu(hash)
  }

  return (
    <themeContext.Provider value={theme}>
      <div>
        <Toaster theme={theme} />
        <header className={css.titleHeader}>
          <h1 className={css.title}>
            <Logo />
          </h1>
          <span className={css.version}>Version: {VERSION}</span>
          <div className="ml-auto">
            <HubUserInfo />
          </div>
        </header>
        <div className="flex m-auto gap-4 justify-center">
          <aside className="min-w-60">
            <div className="sticky top-20">
              <TableOfContents onClick={onClickTableOfContents} />
              <ImportExport />
              <UserSupport />
              <DeveloperSupport />
              <DevTools />
            </div>
          </aside>
          <main>
            <SettingForm className="pt-10" />
          </main>
          <aside className="pl-10 font-mono min-w-70">
            {/* z-10: keeps the preview menu above a RemoteBanner in the body. */}
            <div className="sticky top-20 z-10">
              <div
                ref={setPreviewElm}
                style={{ marginBottom: Math.max(popupHeight + 5, 30) }}
              >
                <SelectContextProvider>
                  <zoomCompensationContext.Provider value={1 / zoomFactor}>
                    <Popup
                      positionElm={previewElm}
                      isPreview={true}
                      ref={setPopupElm}
                    />
                  </zoomCompensationContext.Provider>
                </SelectContextProvider>
              </div>
              <div className="pt-3">
                <HubBanner />
              </div>
              <div>
                <StorageUsage />
              </div>
            </div>
          </aside>
        </div>
        <RemoteBanner />
      </div>
    </themeContext.Provider>
  )
}
