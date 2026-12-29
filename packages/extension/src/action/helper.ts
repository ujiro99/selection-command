import { escapeJson } from "@/lib/utils"
import { needsClipboard, toUrl } from "@/lib/url"
import {
  openPopupWindow,
  openPopupWindowMultiple,
  openTab as openTabWithClipboard,
  openTabs as _openTabs,
  openSidePanel as _openSidePanel,
  closeSidePanel as _closeSidePanel,
  updateSidePanelUrl as _updateSidePanelUrl,
  setSidePanelUrlDirectly,
  readClipboard,
  SidePanelRelayFallbackProps,
  OpenPopupsProps,
  OpenPopupProps,
  OpenPopupAndClickProps,
  OpenTabProps,
  OpenTabsProps,
  OpenSidePanelProps,
} from "@/services/chrome"
import {
  registerSidePanelTab,
  registerSidePanelHostTab as _registerSidePanelHostTab,
} from "@/services/pageAction/serviceWorker-sidePanel"
import { incrementCommandExecutionCount } from "@/services/commandMetrics"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { Ipc, TabCommand, NavigateSidePanelProps } from "@/services/ipc"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { isSidePanelSupported } from "@/services/sidePanelSupport"
import { consumePreOpenedSidePanel } from "@/services/sidePanelPreOpen"
import {
  SIDE_PANEL_RELAY_PATH,
  isRelayableUrl,
  isValidTabId,
} from "@/services/sidePanelUrl"
import type { CommandVariable, UrlParam } from "@/types"

type Sender = chrome.runtime.MessageSender

type execApiProps = {
  url: UrlParam
  pageUrl: string
  pageTitle: string
  fetchOptions: string
  variables: CommandVariable[]
}

export const openPopup = (
  param: OpenPopupProps,
  _: Sender,
  response: (res: boolean) => void,
): boolean => {
  incrementCommandExecutionCount().then(async () => {
    try {
      await openPopupWindow(param)
      response(true)
    } catch (error) {
      console.error("Failed to execute openPopupWindow:", error)
      response(false)
    }
  })
  return true
}

export const openPopups = (
  param: OpenPopupsProps,
  _: Sender,
  response: (res: boolean) => void,
): boolean => {
  incrementCommandExecutionCount().then(async () => {
    try {
      await openPopupWindowMultiple(param)
      response(true)
    } catch (error) {
      console.error("Failed to execute openPopupWindowMultiple:", error)
      response(false)
    }
  })
  return true
}

export const openPopupAndClick = (
  param: OpenPopupAndClickProps,
  _: Sender,
  response: (res: unknown) => void,
): boolean => {
  incrementCommandExecutionCount().then(async () => {
    try {
      const { tabId } = await openPopupWindow(param)
      if (!tabId) {
        console.error("Tab ID is not available after opening popup")
        response(false)
        return
      }
      await Ipc.sendQueue(tabId, TabCommand.clickElement, {
        selector: (param as { selector: string }).selector,
      })
      response(true)
    } catch (error) {
      console.error("Failed to execute openPopupAndClick:", error)
      response(false)
    }
  })
  return true
}

export const openTab = (
  param: OpenTabProps,
  _: Sender,
  response: (res: unknown) => void,
): boolean => {
  openTabWithClipboard(param).then(({ tabId }) => {
    incrementCommandExecutionCount(tabId).then(() => {
      response(true)
    })
  })
  return true
}

export const openTabs = (
  param: OpenTabsProps,
  _: Sender,
  response: (res: boolean) => void,
): boolean => {
  incrementCommandExecutionCount().then(async () => {
    try {
      await _openTabs(param)
      response(true)
    } catch (error) {
      console.error("Failed to execute openTabs:", error)
      response(false)
    }
  })
  return true
}

export const openSidePanel = (
  param: OpenSidePanelProps,
  sender: Sender,
  response: (res: unknown) => void,
): boolean => {
  if (!isSidePanelSupported()) {
    console.debug("Side panel is not supported in this browser")
    response(false)
    return false
  }

  const open = (tabId: number) => {
    // The side panel may have been opened by the service worker before the
    // command ran, when the command started from the browser UI.
    const preOpened = consumePreOpenedSidePanel(tabId)
    // Resolves to whether the side panel was opened and registered for this
    // command, so that a pending page action runs only on its own page.
    const run = async (): Promise<boolean> => {
      const result = await _openSidePanel({ ...param, tabId }, preOpened)
      incrementCommandExecutionCount(tabId)
      // No tab ID when, while the clipboard was read, a later command
      // replaced the page of this side panel, which registers the tab
      // instead, or the user closed the side panel, which must not be
      // registered as open.
      if (result.tabId == null) return false
      // Register the tab ID for tracking
      const newEntry = { tabId, isLinkCommand: param.isLinkCommand ?? false }
      await ServiceWorkerData.update((data) => ({
        sidePanelTabs: data.sidePanelTabs.some((t) => t.tabId === tabId)
          ? data.sidePanelTabs.map((t) => (t.tabId === tabId ? newEntry : t))
          : [...data.sidePanelTabs, newEntry],
      }))
      // The URL with the clipboard text, read when opening the side panel.
      registerSidePanelTab(tabId, result.url, result.clipboardText)
      return true
    }
    run()
      .then(response)
      .catch((error) => {
        console.error("Error during side panel operations:", error)
        response(false)
      })
  }

  // Since it needs to be tied to a user action, avoid asynchronous processing
  // and open the side panel immediately whenever a tab ID is available.
  const tabId = sender.tab?.id ?? ServiceWorkerData.get().activeTabId
  if (tabId != null) {
    open(tabId)
    return true
  }

  // activeTabId may still be the empty default right after the service worker
  // restarts. Wait for the persisted state and retry. This path is
  // asynchronous and may lose the user gesture, but it is only taken when no
  // tab ID is available synchronously, which would fail anyway.
  ServiceWorkerData.ready()
    .then(() => {
      const activeTabId = ServiceWorkerData.get().activeTabId
      if (activeTabId == null) {
        console.warn("No active tab ID available for opening side panel")
        response(false)
        return
      }
      open(activeTabId)
    })
    .catch((error) => {
      console.error("Failed to load service worker data:", error)
      response(false)
    })
  return true
}

export const closeSidePanel = (
  _: unknown,
  sender: Sender,
  response: (res: unknown) => void,
) => {
  const tabId = sender.tab?.id
  if (tabId == null) {
    return false
  }
  enhancedSettings
    .get()
    .then(async (settings) => {
      // Make sure sidePanelTabs is loaded, not the empty default.
      await ServiceWorkerData.ready()
      const serviceWorkerData = ServiceWorkerData.get()
      const tab = serviceWorkerData.sidePanelTabs.find((t) => t.tabId === tabId)
      if (tab) {
        const autoHideEnabled = tab.isLinkCommand
          ? settings.linkCommand.sidePanelAutoHide
          : settings.windowOption.sidePanelAutoHide
        if (autoHideEnabled) {
          await _closeSidePanel(tabId)
        }
      }
      response(true)
    })
    .catch((err) => {
      console.warn("Failed to handle panel click:", err)
      response(false)
    })

  return true
}

/**
 * Handle side panel closed event for a tab
 * @param {number} tabId - The ID of the tab whose side panel was closed
 * @return {Promise<void>} A promise that resolves when the side panel closed event is handled
 * This function is called when a side panel is closed, either by user action or programmatically.
 */
export const sidePanelClosed = async (tabId?: number): Promise<void> => {
  if (tabId == null) return
  try {
    await ServiceWorkerData.update((data) => {
      const { [tabId]: _, ...rest } = data.sidePanelUrls
      return {
        sidePanelTabs: data.sidePanelTabs.filter((t) => t.tabId !== tabId),
        sidePanelUrls: rest,
      }
    })
  } catch (e) {
    console.warn("Failed to cleanup side panel:", e)
  }
}

export const navigateSidePanel = (
  param: NavigateSidePanelProps,
  _sender: Sender,
): boolean => {
  const { url, tabId } = param

  if (!isSidePanelSupported()) {
    console.debug("[navigateSidePanel] Side panel is not supported")
    return false
  }

  // Allow only web pages, as the sender (useSidePanelNavigation) does.
  if (!isRelayableUrl(url)) {
    console.warn("[navigateSidePanel] Invalid URL:", url)
    return false
  }

  // Tab ID validation
  if (tabId == null) {
    console.warn("[navigateSidePanel] No tab ID")
    return false
  }

  // Fire-and-forget: update URL without blocking the message handler
  ServiceWorkerData.ready()
    .then(() => {
      // Check if tab is in sidePanelTabs (after the persisted state is loaded)
      const serviceWorkerData = ServiceWorkerData.get()
      if (!serviceWorkerData.sidePanelTabs.some((t) => t.tabId === tabId)) {
        console.warn("[navigateSidePanel] Tab is not in sidePanelTabs:", tabId)
        return
      }
      return _updateSidePanelUrl({ url, tabId }).then(() => {
        // Update ServiceWorkerData's sidePanelUrls
        return ServiceWorkerData.update((data) => ({
          sidePanelUrls: {
            ...data.sidePanelUrls,
            [tabId]: url,
          },
        }))
      })
    })
    .catch((error) => {
      console.error("[navigateSidePanel] Error:", error)
    })

  return false
}

/**
 * Check whether the message was sent from the side panel relay page of this
 * extension. The URL is compared without the query and hash so that other
 * pages are not accepted.
 */
const isRelayPageSender = (sender: Sender): boolean => {
  const relayUrl = chrome.runtime.getURL(SIDE_PANEL_RELAY_PATH)
  const senderPage = sender.url?.split(/[?#]/)[0]
  return sender.id === chrome.runtime.id && senderPage === relayUrl
}

/**
 * Register the tab hosting the side panel, sent from the relay page when the
 * side panel is hosted as a tab (e.g. Vivaldi). Content scripts in such a side
 * panel connect with sender.tab like normal tabs, so the service worker needs
 * this to treat them as side panels. Responds after the registration so the
 * relay page can navigate safely.
 */
export const registerSidePanelHostTab = (
  _: unknown,
  sender: Sender,
  response: (res: boolean) => void,
): boolean => {
  const tabId = sender.tab?.id
  if (!isRelayPageSender(sender) || !isValidTabId(tabId)) {
    console.warn("[registerSidePanelHostTab] Invalid sender:", sender.url)
    response(false)
    return false
  }

  _registerSidePanelHostTab(tabId)
    .then(() => response(true))
    .catch((e) => {
      console.error("[registerSidePanelHostTab] Failed:", e)
      response(false)
    })
  return true
}

/**
 * Handle a request from the side panel relay page that could not navigate to
 * the target URL by itself. See services/sidePanelUrl.ts for details.
 */
export const sidePanelRelayFallback = (
  param: SidePanelRelayFallbackProps,
  sender: Sender,
): boolean => {
  const { url, tabId } = param

  // Accept requests only from the relay page of this extension.
  if (!isRelayPageSender(sender)) {
    console.warn("[sidePanelRelayFallback] Invalid sender:", sender.url)
    return false
  }
  if (!isRelayableUrl(url) || !isValidTabId(tabId)) {
    console.warn("[sidePanelRelayFallback] Invalid param:", param)
    return false
  }

  setSidePanelUrlDirectly({ url, tabId }).catch((e) => {
    console.error("[sidePanelRelayFallback] Failed:", e)
  })
  return false
}

function bindVariables(
  str: string,
  variables: CommandVariable[],
  obj: { [key: string]: string },
): string {
  const arr = [...variables]
  for (const [key, value] of Object.entries(obj)) {
    arr.push({ name: key, value: value })
  }
  let res = str
  for (const v of arr) {
    // As a function, so that `$` in the value has no special meaning.
    res = res.replaceAll(`\${${v.name}}`, () => v.value)
  }
  return res
}

export const execApi = (
  param: execApiProps,
  _: Sender,
  response: (res: unknown) => void,
): boolean => {
  const { url, pageUrl, pageTitle, fetchOptions, variables } = param
  // Always respond, or the caller waits forever. An Error does not survive
  // the message passing, so send its message instead.
  const fail = (e: unknown) =>
    response({ ok: false, res: e instanceof Error ? e.message : String(e) })

  const run = async (clipboardText?: string) => {
    let opt: RequestInit
    try {
      const text = clipboardText ?? url.selectionText
      const str = bindVariables(fetchOptions, variables, {
        // A URL may have a backslash, e.g. in its query.
        pageUrl: escapeJson(escapeJson(pageUrl)),
        pageTitle: escapeJson(escapeJson(pageTitle)),
        text: escapeJson(escapeJson(text)),
      })
      opt = JSON.parse(str)
    } catch (e) {
      // e.g. fetchOptions that are not valid JSON after binding the variables.
      console.error(e)
      fail(e)
      return
    }
    try {
      const res = await fetch(toUrl(url, clipboardText), opt)
      // A successful API may answer with an empty or non-JSON body (e.g.
      // 204 No Content), so judge the result by the status, not the body.
      let json: unknown = null
      try {
        json = await res.json()
      } catch {
        // Not JSON: keep null
      }
      response({ ok: res.ok, res: json })
    } catch (e) {
      console.warn("execApi failed:", e)
      fail(e)
    }
  }

  if (needsClipboard(url)) {
    readClipboard()
      .then(({ clipboardText, err }) => {
        // Do not call the API with an empty text in place of the clipboard's.
        if (err) throw new Error(err)
        return run(clipboardText)
      })
      .catch((e) => {
        console.warn("execApi failed to read the clipboard:", e)
        fail(e)
      })
  } else {
    void run()
  }
  // return async
  return true
}
