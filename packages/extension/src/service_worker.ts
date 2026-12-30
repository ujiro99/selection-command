import { isDebug, OPTION_PAGE_PATH, SCREEN } from "@/const"
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import {
  Ipc,
  ServiceWorkerCommand,
  TabCommand,
  CONNECTION_APP,
} from "@/services/ipc"
import type { UserSettings } from "@/types"
import type {
  IpcCallback,
  OpenOptionProps,
  ZoomChangedProps,
} from "@/services/ipc"
import { Settings } from "@/services/settings/settings"
import { importSettings } from "@/services/settings/importExport"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import * as PageActionServiceWorker from "@/services/pageAction/serviceWorker"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { ContextMenu } from "@/services/contextMenus"
import {
  closeWindow,
  windowExists,
  getCurrentTab,
  openOptionPage,
  forgetSidePanelGeneration,
  markSidePanelClosed,
} from "@/services/chrome"
import { WindowStackManager } from "@/services/windowStackManager"
import {
  OPTION_OPEN_SOURCE,
  clearOptionOpenSource,
  recordOptionOpenSource,
  type OptionOpenSource,
} from "@/services/optionOpenSource"
import { PopupAutoClose } from "@/services/popupAutoClose"
import { findMatchingPageRule } from "@/lib/url"
import * as ActionHelper from "@/action/helper"
import * as HubServiceWorker from "@/services/hub/serviceWorker"
import * as IconColorServiceWorker from "@/services/iconColor/serviceWorker"
import { getSidePanelEvent } from "@/services/sidePanelSupport"
import { initSidePanelUrlMode } from "@/services/sidePanelUrl"
import {
  allowSessionStorageInContentScripts,
  registerLifecycleListeners,
} from "@/services/lifecycle/serviceWorker"
import { registerShortcutListeners } from "@/services/shortcut/serviceWorker"
import {
  openHoverCardWindow,
  onHoverCardWindowRemoved,
  getHoverCardWindowCommandId,
  isHoverCardWindow,
  savePictureInPictureSize,
} from "@/services/hoverCard/windowService"
import {
  showHoverWindow,
  hideHoverWindow,
  moveHoverWindow,
  onHoverWindowPointer,
  onHoverWindowResize,
  promoteHoverWindow,
  onHoverWindowRemoved,
  onHoverWindowBoundsChanged,
  onHoverWindowFocusChanged,
} from "@/services/hoverCard/hoverWindowService"
import type {
  HoverWindowPointerProps,
  HoverWindowResizeProps,
  HideHoverWindowProps,
  PromoteHoverWindowProps,
  ShowHoverWindowProps,
} from "@/services/hoverCard/hoverWindow"
import { TRANSLATE_SITE_POPUP_ID } from "@/services/hoverCard/translateSite"
import {
  fetchWiktionaryDefinition,
  type FetchWiktionaryProps,
} from "@/services/hoverCard/wiktionaryApi"
import { refreshExchangeRates } from "@/services/currency/exchangeRateStore"

import { importIf } from "@import-if"
importIf("production", "./lib/sentry/initialize")

ServiceWorkerData.init()
initSidePanelUrlMode()

// Must run synchronously: an event that wakes the service worker is lost when
// its listener is registered after an await.
registerLifecycleListeners()
registerShortcutListeners()
// Content scripts may be waiting for the session storage, so grant it on
// every start without waiting for an event.
void allowSessionStorageInContentScripts()

type Sender = chrome.runtime.MessageSender

export type addPageRuleProps = {
  url: string
}

const getTabId = (
  _: unknown,
  sender: Sender,
  response: (res: unknown) => void,
) => {
  response(sender.tab?.id)
  return false
}

const getZoom = (
  _: unknown,
  sender: Sender,
  response: (res: unknown) => void,
) => {
  const tabId = sender.tab?.id
  if (tabId == null) {
    response(1)
    return false
  }
  chrome.tabs
    .getZoom(tabId)
    .then((zoomFactor) => response(zoomFactor))
    .catch((error) => {
      console.warn("Failed to get zoom:", error)
      response(1)
    })
  return true
}

const getActiveTabId = (
  _: unknown,
  _sender: Sender,
  response: (res: unknown) => void,
) => {
  getCurrentTab()
    .then((tab) => response(tab?.id))
    .catch((e) => {
      console.error("Failed to get active tab", e)
      // Same as when no active tab exists.
      response(undefined)
    })
  return true
}

// Closes the sender's own tab. Routed through the service worker (rather
// than the page calling chrome.tabs.remove() on itself) since a page closing
// its own tab is the more robust pattern - it keeps tab lifecycle decisions
// in one place alongside the rest of the extension's tab management.
//
// Responds *before* removing the tab, not after: the sender is awaiting this
// response in the very tab we're about to close, so if the response only
// arrived once chrome.tabs.remove() had resolved, that await would be racing
// its own tab's teardown. Acknowledging first lets the sender's promise
// settle cleanly while its tab is still fully alive; the removal itself
// follows as a fire-and-forget side effect.
const closeTab = (
  _: unknown,
  sender: Sender,
  response: (res: unknown) => void,
) => {
  const tabId = sender.tab?.id
  response(tabId != null)
  if (tabId != null) {
    chrome.tabs.remove(tabId)
  }
  return false
}

const onConnect = async function (port: chrome.runtime.Port) {
  if (port.name !== CONNECTION_APP) return
  port.onDisconnect.addListener(() => onDisconnect(port))
  const tabId = port.sender?.tab?.id
  // Side panel pages have no tab.id (port.sender.origin is set instead),
  // except for side panels hosted as tabs (e.g. Vivaldi), which are registered
  // by the relay page. Such tabs are not added to connectedTabs so that their
  // content scripts reconnect after navigation like other side panels.
  if (tabId && !(await PageActionServiceWorker.isSidePanelHostTab(tabId))) {
    ServiceWorkerData.update((data) => ({
      connectedTabs: [...data.connectedTabs, tabId],
    }))
  } else {
    await PageActionServiceWorker.handleSidePanelConnect(port)
  }
}
const onDisconnect = async function (port: chrome.runtime.Port) {
  if (port.name !== CONNECTION_APP) return
  if (chrome.runtime.lastError) {
    if (
      !chrome.runtime.lastError.message?.match("moved into back/forward cache")
    ) {
      console.warn("Connection error:", chrome.runtime.lastError.message)
    }
  }
  const tabId = port.sender?.tab?.id
  // Await the same lookup as onConnect so that the updates of connectedTabs
  // are applied in the order of the events. Otherwise a disconnect during the
  // first lookup after the service worker wakes up could be applied before
  // the connect, leaving a stale tab ID in connectedTabs.
  if (tabId && !(await PageActionServiceWorker.isSidePanelHostTab(tabId))) {
    ServiceWorkerData.update((data) => ({
      connectedTabs: data.connectedTabs.filter((id) => id !== tabId),
    }))
  }
}
chrome.runtime.onConnect.addListener(onConnect)

/**
 * Find a normal window to open a popup's page in as a tab.
 * Prefers the window the popup was opened from. A popup can outlive it (e.g.
 * with Keep Open) or be opened from another popup, so falls back to the
 * last focused normal window, then any normal window. Returns undefined when no
 * normal window exists.
 */
const findTabTargetWindowId = async (
  srcWindowId: number | undefined,
  incognito: boolean,
): Promise<number | undefined> => {
  if (srcWindowId != null) {
    const src = await windowExists(srcWindowId)
    if (src.exists && src.window.type === "normal") return srcWindowId
  }
  const windows = (
    await chrome.windows.getAll({ windowTypes: ["normal"] })
  ).filter((w) => w.incognito === incognito)
  // The popup itself has the focus when its button is clicked, so no normal
  // window is focused here. Use the last focused normal window instead.
  const lastFocused = await chrome.windows
    .getLastFocused({ windowTypes: ["normal"] })
    .catch(() => undefined)
  return (windows.find((w) => w.id === lastFocused?.id) ?? windows[0])?.id
}

/**
 * A message handler for the hover card windows: runs the action and
 * responds whether it succeeded, logging the failure. An action that
 * resolves to false did nothing, which is not a success either.
 */
const hoverCardHandler =
  <P>(
    action: (param: P, sender: Sender) => Promise<unknown>,
    failure: string,
  ) =>
  (param: P, sender: Sender, response: (res: unknown) => void): boolean => {
    // The windows are extension pages, which cannot open in incognito in
    // the "spanning" mode: they would open as normal windows showing the
    // selection of the incognito tab.
    if (sender.tab?.incognito) {
      response(false)
      return false
    }
    action(param, sender)
      .then((result) => response(result !== false))
      .catch((e) => {
        console.error(failure, e)
        response(false)
      })
    return true
  }

/**
 * openOptionPage() that also records how the page was opened. When an
 * options page tab that is already open is only brought to the front, the
 * page does not load again, so option_screen_opened is sent from here with
 * `tab_reused`.
 *
 * The page is opened without waiting for the record to be written: writing
 * the session storage is far quicker than loading the page, and callers
 * expect the tab to be opened right away.
 */
function openOptionPageFrom(
  source: OptionOpenSource,
  path: string = OPTION_PAGE_PATH,
): ReturnType<typeof openOptionPage> {
  const recorded = recordOptionOpenSource(source)
  // Promise.resolve keeps a value that is not a promise from throwing here.
  return Promise.resolve(openOptionPage(path)).then(async (result) => {
    // A navigation (path with parameters) loads the page, which reads the
    // source itself.
    if (result != null && !result.created && path === OPTION_PAGE_PATH) {
      await recorded
      await clearOptionOpenSource()
      sendEvent(
        ANALYTICS_EVENTS.OPTION_SCREEN_OPENED,
        { open_source: source, tab_reused: "true" },
        SCREEN.SERVICE_WORKER,
      )
    }
    return result
  })
}

const commandFuncs = {
  [ServiceWorkerCommand.openPopup]: ActionHelper.openPopup,
  [ServiceWorkerCommand.openPopups]: ActionHelper.openPopups,
  [ServiceWorkerCommand.openPopupAndClick]: ActionHelper.openPopupAndClick,
  [ServiceWorkerCommand.openTab]: ActionHelper.openTab,
  [ServiceWorkerCommand.openTabs]: ActionHelper.openTabs,
  [ServiceWorkerCommand.openSidePanel]: (
    param: Parameters<typeof ActionHelper.openSidePanel>[0],
    sender: Sender,
    response: (res: unknown) => void,
  ): boolean => {
    return ActionHelper.openSidePanel(
      param,
      sender,
      async (result: unknown) => {
        // If the side panel was already open (port retained), execute pending action
        // via the existing port without waiting for a new onConnect event.
        if (result === true) {
          await PageActionServiceWorker.handleSidePanelOpened()
        }
        response(result)
      },
    )
  },
  [ServiceWorkerCommand.closeSidePanel]: ActionHelper.closeSidePanel,
  [ServiceWorkerCommand.navigateSidePanel]: ActionHelper.navigateSidePanel,
  [ServiceWorkerCommand.sidePanelRelayFallback]:
    ActionHelper.sidePanelRelayFallback,
  [ServiceWorkerCommand.registerSidePanelHostTab]:
    ActionHelper.registerSidePanelHostTab,
  [ServiceWorkerCommand.execApi]: ActionHelper.execApi,

  [ServiceWorkerCommand.openOption]: (param?: OpenOptionProps): boolean => {
    const id = param?.editCommandId
    const path = id
      ? `${OPTION_PAGE_PATH}?editCommand=${encodeURIComponent(id)}#commands`
      : undefined
    // The edit dialog is opened only from the hover card's word lookup hint;
    // otherwise this is the menu's settings item.
    const source = id
      ? OPTION_OPEN_SOURCE.HOVER_CARD
      : OPTION_OPEN_SOURCE.MENU_ITEM
    openOptionPageFrom(source, path).catch((e) =>
      console.error("Failed to open option page", e),
    )
    return false
  },

  [ServiceWorkerCommand.openShortcuts]: (): boolean => {
    chrome.tabs.create({
      url: "chrome://extensions/shortcuts",
    })
    return false
  },

  [ServiceWorkerCommand.addPageRule]: (param: addPageRuleProps): boolean => {
    const add = async () => {
      const settings = await enhancedSettings.get()
      const pageRules = settings.pageRules ?? []
      const matchingRule = findMatchingPageRule(pageRules, param.url)
      if (matchingRule == null) {
        await openOptionPageFrom(
          OPTION_OPEN_SOURCE.ADD_PAGE_RULE,
          `${OPTION_PAGE_PATH}?addPageRule=${encodeURIComponent(param.url)}#pageRules`,
        )
      } else {
        await openOptionPageFrom(
          OPTION_OPEN_SOURCE.ADD_PAGE_RULE,
          `${OPTION_PAGE_PATH}?editPageRule=${encodeURIComponent(matchingRule.urlPattern)}#pageRules`,
        )
      }
    }
    add().catch((e) => console.error("Failed to open option page", e))
    return false
  },

  [ServiceWorkerCommand.canOpenInTab]: (
    _: unknown,
    sender: Sender,
    response: (res: unknown) => void,
  ) => {
    const windowId = sender.tab?.windowId
    if (windowId == null) {
      response(false)
      return false
    }
    WindowStackManager.findWindow(windowId)
      .then((w) => response(w != null))
      .catch((e) => {
        console.error("Failed to find window", e)
        response(false)
      })
    return true
  },

  [ServiceWorkerCommand.openInTab]: (
    _: unknown,
    sender: Sender,
    response: (res: unknown) => void,
  ) => {
    const handleOpenInTab = async () => {
      const windowId = sender.tab?.windowId
      const url = sender.tab?.url ?? sender.url
      if (windowId == null || !url) {
        response(false)
        return
      }

      const w = await WindowStackManager.findWindow(windowId)
      const incognito = sender.tab?.incognito ?? false
      const targetId = await findTabTargetWindowId(w?.srcWindowId, incognito)
      try {
        if (targetId != null) {
          await chrome.tabs.create({ url, windowId: targetId })
        } else {
          await chrome.windows.create({ url, incognito })
        }
      } catch (e) {
        // Keep the popup open so the page isn't lost.
        console.error("Failed to open in tab", e)
        response(false)
        return
      }

      await closeWindow(windowId, "openInTab")
      await WindowStackManager.removeWindow(windowId)
      response(true)
    }

    handleOpenInTab().catch((e) => {
      console.error("Failed to open in tab", e)
      response(false)
    })
    return true
  },

  [ServiceWorkerCommand.getPopupKeepOpen]: (
    _: unknown,
    sender: Sender,
    response: (res: unknown) => void,
  ) => {
    const windowId = sender.tab?.windowId
    if (windowId == null) {
      response(false)
      return false
    }
    WindowStackManager.isKeepOpen(windowId)
      .then(response)
      .catch((e) => {
        console.error("Failed to get keep open", e)
        response(false)
      })
    return true
  },

  [ServiceWorkerCommand.setPopupKeepOpen]: (
    param: { keepOpen: boolean },
    sender: Sender,
    response: (res: unknown) => void,
  ) => {
    const windowId = sender.tab?.windowId
    if (windowId == null) {
      response(false)
      return false
    }
    const handleSetKeepOpen = async () => {
      try {
        await WindowStackManager.setKeepOpen(windowId, param.keepOpen)
        response(await WindowStackManager.isKeepOpen(windowId))
      } catch (e) {
        console.error("Failed to set keep open", e)
        // The update failed, so the window still has the previous state.
        response(!param.keepOpen)
      }
    }
    handleSetKeepOpen()
    return true
  },

  [ServiceWorkerCommand.onHidden]: (
    _param: any,
    sender: Sender,
    response: (res: unknown) => void,
  ) => {
    const handleOnHidden = async () => {
      const windowId = sender.tab?.windowId
      const tabId = sender.tab?.id
      if (!windowId || !tabId) {
        response(true)
        return
      }

      const stack = await WindowStackManager.getStack()

      const src = stack.find((s) => s.find((w) => w.srcWindowId === windowId))
      if (src) {
        // Do nothing when the window is src window.
        response(true)
        return
      }

      const layer = stack.find((s) => s.find((w) => w.id === windowId))
      // Keep open windows don't count as multiple links opened at once.
      const closableWindows = layer?.filter((w) => !w.keepOpen) ?? []
      const window = closableWindows.find((w) => w.id === windowId)
      if (!window || closableWindows.length > 1) {
        // Do nothing when the window isn't in the layer, is marked as keep open,
        // or multiple links are opened. Returning before scheduleClose also keeps
        // a pending close of other windows from being cancelled.
        response(true)
        return
      }

      // Schedule popup window to close with configured delay
      await PopupAutoClose.scheduleClose([window], "onHidden")
      response(false)
    }

    handleOnHidden().catch((e) => {
      console.error("Failed to handle onHidden", e)
      // true means no close was scheduled.
      response(true)
    })
    return true
  },

  [ServiceWorkerCommand.getTabId]: getTabId,
  [ServiceWorkerCommand.getActiveTabId]: getActiveTabId,
  [ServiceWorkerCommand.getZoom]: getZoom,
  [ServiceWorkerCommand.closeTab]: closeTab,
  [ServiceWorkerCommand.resolveIconColors]:
    IconColorServiceWorker.resolveIconColors,

  // The hover card windows: the kept one, and the one shown on hover.
  [ServiceWorkerCommand.openHoverCardWindow]: hoverCardHandler(
    openHoverCardWindow,
    "Failed to open the hover card window",
  ),
  [ServiceWorkerCommand.showHoverWindow]: hoverCardHandler(
    (param: ShowHoverWindowProps, sender) =>
      showHoverWindow({ ...param, ownerTabId: sender.tab?.id }),
    "Failed to show the hover window",
  ),
  [ServiceWorkerCommand.hideHoverWindow]: hoverCardHandler(
    (param: HideHoverWindowProps) =>
      hideHoverWindow(param.ownerId, param.reason),
    "Failed to hide the hover window",
  ),
  [ServiceWorkerCommand.moveHoverWindow]: hoverCardHandler(
    moveHoverWindow,
    "Failed to move the hover window",
  ),
  [ServiceWorkerCommand.hoverWindowResize]: hoverCardHandler(
    (param: HoverWindowResizeProps) =>
      onHoverWindowResize(param, updateWindowSize),
    "Failed to record the hover window size",
  ),
  [ServiceWorkerCommand.hoverWindowPointer]: hoverCardHandler(
    async (param: HoverWindowPointerProps) =>
      onHoverWindowPointer(param.target, param.inside),
    "Failed to report the pointer on the hover window",
  ),
  [ServiceWorkerCommand.savePictureInPictureSize]: hoverCardHandler(
    savePictureInPictureSize,
    "Failed to save the picture-in-picture size",
  ),
  [ServiceWorkerCommand.promoteHoverWindow]: hoverCardHandler(
    (param: PromoteHoverWindowProps) => promoteHoverWindow(param.windowId),
    "Failed to keep the hover window",
  ),

  [ServiceWorkerCommand.fetchWiktionaryDefinition]: (
    param: FetchWiktionaryProps,
    sender: Sender,
    response: (res: unknown) => void,
  ): boolean => {
    // Words selected in incognito are kept from Wikimedia: the hover card
    // windows do not open from incognito (hoverCardHandler), and the result
    // shown on the page instead does not look words up. This rejects any
    // other call from an incognito tab's content script.
    if (sender.tab?.incognito) {
      response({ status: "error", message: "Not in incognito" })
      return false
    }
    // It returns its failures; this is in case it throws, so that the
    // caller does not wait forever.
    fetchWiktionaryDefinition(param)
      .then(response)
      .catch((e) => response({ status: "error", message: String(e) }))
    return true
  },

  // Only the rate table is fetched: no selected text is sent.
  [ServiceWorkerCommand.fetchExchangeRates]: (
    _: unknown,
    __: Sender,
    response: (res: unknown) => void,
  ): boolean => {
    refreshExchangeRates()
      .then(response)
      .catch((e) => response({ status: "error", message: String(e) }))
    return true
  },

  //
  // Hub
  //
  [ServiceWorkerCommand.shareCommandToHub]: HubServiceWorker.shareCommandToHub,
  [ServiceWorkerCommand.editCommandToHub]: HubServiceWorker.editCommandToHub,
  [ServiceWorkerCommand.pushEditToHub]: HubServiceWorker.pushEditToHub,
  [ServiceWorkerCommand.getSharedCommandIds]:
    HubServiceWorker.getSharedCommandIds,

  //
  // PageAction
  //
  [ServiceWorkerCommand.addPageAction]: PageActionServiceWorker.add,
  [ServiceWorkerCommand.updatePageAction]: PageActionServiceWorker.update,
  [ServiceWorkerCommand.removePageAction]: PageActionServiceWorker.remove,
  [ServiceWorkerCommand.resetPageAction]: PageActionServiceWorker.reset,
  [ServiceWorkerCommand.startPageActionRecorder]:
    PageActionServiceWorker.openRecorder,
  [ServiceWorkerCommand.finishPageActionRecorder]:
    PageActionServiceWorker.closeRecorder,
  [ServiceWorkerCommand.previewPageAction]: PageActionServiceWorker.preview,
  [ServiceWorkerCommand.stopPageAction]: PageActionServiceWorker.stopRunner,
  [ServiceWorkerCommand.openAndRunPageAction]:
    PageActionServiceWorker.openAndRun,
} as { [key: string]: IpcCallback }

for (const key in ServiceWorkerCommand) {
  const command = ServiceWorkerCommand[key as keyof typeof ServiceWorkerCommand]
  Ipc.addListener(command, commandFuncs[key])
}

HubServiceWorker.initHubExternalListener()

const updateWindowSize = async (
  commandId: string,
  width: number,
  height: number,
) => {
  // Not a saved command; the popup keeps the default size.
  if (commandId === TRANSLATE_SITE_POPUP_ID) return
  const obj = await enhancedSettings.get()
  const found = obj.commands.find((c) => c.id === commandId)
  if (found) {
    // Moving a window reports its bounds too, e.g. the hover window that
    // follows the menu item while the page scrolls: write only a new size.
    if (
      found.popupOption?.width === width &&
      found.popupOption?.height === height
    ) {
      return
    }
    found.popupOption = {
      width,
      height,
    }
    await Settings.updateCommands([found])
  } else {
    console.warn("command not found", commandId)
  }
}

const updateActiveTabId = async (activeTabId?: number) => {
  if (activeTabId == null) {
    const activeTab = await getCurrentTab()
    activeTabId = activeTab?.id
  }
  if (activeTabId != null) {
    await ServiceWorkerData.update({ activeTabId })
  }
}

chrome.action.onClicked.addListener(() => {
  openOptionPageFrom(OPTION_OPEN_SOURCE.TOOLBAR_ICON).catch((e) =>
    console.error("Failed to open option page", e),
  )
})

const handleWindowFocusChanged = async (windowId: number) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return

  // The hover window closes once another window takes the focus. The page
  // of its menu is told, to close the menu too unless the pointer is on it:
  // on macOS, the page gets no event of the click that took the focus.
  // The page keeps the menu with "Keep Menu Open on Focus Change".
  onHoverWindowFocusChanged(windowId, ({ ownerTabId }) => {
    if (ownerTabId == null) return
    chrome.tabs
      .get(ownerTabId)
      .then((tab) => {
        if (tab.windowId !== windowId) return
        return Ipc.sendTab(ownerTabId, TabCommand.hoverWindowDismissed)
      })
      .catch(() => {})
  })

  // The hover card windows take the focus when shown, e.g. on hover over a
  // menu item: that must not close the popups, including the one the menu
  // is in, nor make the window the active tab.
  const hoverCardWindow = await isHoverCardWindow(windowId).catch((e) => {
    console.error("Failed to check the hover card window", e)
    return false
  })
  if (hoverCardWindow) return

  // Update active tab ID
  await updateActiveTabId()

  // Get windows to close based on focus change
  const windowsToClose = await WindowStackManager.getWindowsToClose(windowId)

  // Schedule popup windows to close with configured delay.
  await PopupAutoClose.scheduleClose(windowsToClose)
}

chrome.windows.onFocusChanged.addListener(handleWindowFocusChanged)

// In headless Chrome every window reports focused, so focusing a window does
// not fire onFocusChanged. Expose the handler only in the E2E worker so that
// Playwright can simulate a focus change.
if (import.meta.env.MODE === "e2e") {
  Object.assign(globalThis, {
    __e2eHandleWindowFocusChanged: handleWindowFocusChanged,
    // Imports settings as the options page does, without its UI, so that
    // tests can set up their settings quickly.
    __e2eImportSettings: (settings: UserSettings) => importSettings(settings),
  })
}

chrome.windows.onRemoved.addListener(async (windowId: number) => {
  // Stop following the selection once the hover card window is closed.
  onHoverCardWindowRemoved(windowId).catch((e) =>
    console.error("Failed to clear the hover card window state", e),
  )
  onHoverWindowRemoved(windowId).catch((e) =>
    console.error("Failed to clear the hover window state", e),
  )

  // Wait for the persisted state so we never write back the empty default.
  await ServiceWorkerData.ready()

  // Drop windows closed by the user, so stale entries don't affect
  // auto-close decisions. Does nothing for windows not in the stack.
  await WindowStackManager.removeWindow(windowId)

  const normalWindows = ServiceWorkerData.get().normalWindows ?? []
  if (!normalWindows.some((w) => w.id === windowId)) return

  // Compute from the latest state inside the updater.
  await ServiceWorkerData.update((data) => ({
    normalWindows: (data.normalWindows ?? []).filter((w) => w.id !== windowId),
  }))
})

chrome.windows.onBoundsChanged.addListener(async (window) => {
  // The hover card windows (the kept one and the hover window) keep their
  // size in the command, as popups do.
  // A minimized window (e.g. the kept window in Picture-in-Picture)
  // does not have the size the user set.
  const minimized = window.state === "minimized"
  const boundsUpdated = minimized
    ? undefined
    : onHoverWindowBoundsChanged(window).catch((e) =>
        console.error("Failed to record the hover window bounds", e),
      )
  if (window.id != null && window.width && window.height) {
    const hoverCardCommandId = await getHoverCardWindowCommandId(
      window.id,
    ).catch((e) => {
      console.error("Failed to read the hover card window state", e)
      return null
    })
    if (hoverCardCommandId != null) {
      if (!minimized) {
        // Let any in-flight drag save finish before writing the committed size.
        await boundsUpdated
        await updateWindowSize(hoverCardCommandId, window.width, window.height)
      }
      return
    }
  }

  await ServiceWorkerData.ready()
  const data = ServiceWorkerData.get()
  const windowStack = await WindowStackManager.getStack()
  for (const layer of [...windowStack, data.normalWindows]) {
    const w = layer.find((v) => v.id === window.id)
    if (w) {
      if (w.id === window.id && window.width && window.height) {
        updateWindowSize(w.commandId, window.width, window.height)
        return
      }
    }
  }
})

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  // The tab of a hover card window becomes active when the window opens,
  // e.g. on hover over a menu item: that must not close the menu the window
  // came from, nor make that tab the active tab.
  const hoverCardWindow = await isHoverCardWindow(activeInfo.windowId).catch(
    (e) => {
      console.error("Failed to check the hover card window", e)
      return false
    },
  )
  if (hoverCardWindow) return

  const settings = await enhancedSettings.getSection(
    CACHE_SECTIONS.USER_SETTINGS,
  )
  if (!settings.startupMethod?.keepMenuOpenOnFocusChange) {
    // Force close the menu
    try {
      const ret = await Ipc.sendAllTab(TabCommand.closeMenu)
      ret.filter((v) => v).forEach((v) => console.debug(v))
    } catch (error) {
      console.error("Failed to close menu:", error)
    }
  }

  try {
    await updateActiveTabId(activeInfo.tabId)
  } catch (error) {
    console.error("Failed to get active screen ID:", error)
  }
})

if (isDebug) {
  chrome.action.setIcon({
    path: {
      16: "/icon16-dev.png",
      32: "/icon32-dev.png",
    },
  })
}

// Register the click listener synchronously, so a click that wakes the service
// worker is not lost. The handler waits for commandIdObj to be restored first.
// syncCommandIdObj catches its own errors, so this promise never rejects.
const commandIdObjReady = ContextMenu.syncCommandIdObj()
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  // Must run before any await to keep the user gesture.
  ContextMenu.preOpenSidePanel(info, tab)
  await commandIdObjReady
  await ContextMenu.onClicked(info, tab)
})

Settings.addChangedListener(() => ContextMenu.init())

// for debug
// chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(
//   (details: chrome.declarativeNetRequest.MatchedRuleInfoDebug) => {
//     console.debug(details)
//   },
// )

// Side panel is an optional capability (e.g. not available on Opera), so
// each event is feature-detected individually.
getSidePanelEvent("onOpened")?.addListener(async () => {
  const settings = await enhancedSettings.getSection(
    CACHE_SECTIONS.USER_SETTINGS,
  )
  if (!settings.startupMethod?.keepMenuOpenOnFocusChange) {
    // Force close the menu
    try {
      const ret = await Ipc.sendAllTab(TabCommand.closeMenu)
      ret.filter((v) => v).forEach((v) => console.debug(v))
    } catch (error) {
      console.error("Failed to close menu:", error)
    }
  }
})

// Let the content script cancel the browser zoom on the popup menu.
chrome.tabs.onZoomChange.addListener(({ tabId, newZoomFactor }) => {
  Ipc.sendTab<ZoomChangedProps>(tabId, TabCommand.zoomChanged, {
    zoomFactor: newZoomFactor,
  })
})

// SidePanel auto-hide functionality
// Track tabs with active side panels
chrome.tabs.onRemoved.addListener((tabId) => {
  ActionHelper.sidePanelClosed(tabId)
  forgetSidePanelGeneration(tabId)
  updateActiveTabId()
  PageActionServiceWorker.unregisterSidePanelHostTab(tabId)
})
getSidePanelEvent("onClosed")?.addListener(({ tabId }) => {
  if (tabId != null) markSidePanelClosed(tabId)
  ActionHelper.sidePanelClosed(tabId)
})

// Export functions for testing
export const testExports = {
  commandFuncs,
  updateWindowSize,
  onConnect,
  onDisconnect,
}

self.addEventListener("error", (event) => {
  console.error("error", event)
})

self.addEventListener("unhandledrejection", (event) => {
  console.error("unhandledrejection", event)
})
