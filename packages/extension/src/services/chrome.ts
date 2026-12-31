import { sleep, isOverBytes } from "@/lib/utils"
import { toUrl, needsClipboard } from "@/lib/url"
import { getGoogleFaviconUrl, isPrivateHost } from "@/lib/favicon"
import type { ScreenSize } from "@/services/dom"
import type { ShowToastParam, UrlParam, WindowLayer } from "@/types"
import {
  OPTION_PAGE_PATH,
  POPUP_OFFSET,
  POPUP_TYPE,
  WINDOW_STATE,
} from "@/const"
import { PopupOption } from "@/services/option/defaultSettings"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { WindowStackManager } from "@/services/windowStackManager"
import { TabCommand } from "@/services/ipc"
import { getScreenSize } from "@/services/screen"
import { readOffscreenClipboard } from "@/services/offscreenClipboard"
import { Ipc } from "@/services/ipc"
import { t } from "@/services/i18n"
import {
  isSidePanelSupported,
  isSidePanelCloseSupported,
} from "@/services/sidePanelSupport"
import {
  SIDE_PANEL_RELAY_PATH,
  toSidePanelPath,
  markDirectUrlSupported,
} from "@/services/sidePanelUrl"

/**
 * Check if a window exists
 * @param {number} windowId - The ID of the window to check
 * @returns {Promise<boolean>} True if the window exists, false otherwise
 */
export const windowExists = async (
  windowId: number,
): Promise<
  { exists: true; window: chrome.windows.Window } | { exists: false }
> => {
  try {
    const window = await chrome.windows.get(windowId)
    return { exists: true, window }
  } catch {
    return { exists: false }
  }
}

/**
 * Replaces a favicon too large to store (e.g. a data URL) with the Google
 * favicon service URL. Private hosts are never disclosed to the service.
 */
const failsafe = (url: string, favicon: string) => {
  if (isOverBytes(favicon, 1000)) {
    if (isPrivateHost(url)) {
      throw new Error(`favicon too large: ${url}`)
    }
    console.warn("favicon failsafe", url)
    return getGoogleFaviconUrl(url)
  }
  return favicon
}

/** Max time to wait for the page to finish loading. */
const FETCH_ICON_LOAD_TIMEOUT_MS = 5000
/**
 * Max time to wait for `favIconUrl` after the page has finished loading.
 * Chrome downloads the favicon only after the load completes and reports
 * `favIconUrl` in a separate `onUpdated` event once the download finishes,
 * so a large or uncached favicon can arrive hundreds of milliseconds later.
 */
const FETCH_ICON_FAVICON_WAIT_MS = 3000

/**
 * Get favicon url from url.
 * Opens the url in a minimized window and reads the favicon reported by the
 * browser. Falls back to the Google favicon service when the browser does not
 * report a favicon in time, unless the url points at a private host.
 *
 * @param {string} url
 * @returns {Promise<string>} favicon url
 * @throws When no favicon is reported for a private host.
 */
export const fetchIconUrl = async (url: string): Promise<string> => {
  let tabId: number | undefined
  let latestFavIconUrl: string | undefined
  let loadTimer: ReturnType<typeof setTimeout> | undefined
  let faviconTimer: ReturnType<typeof setTimeout> | undefined
  let settle: () => void = () => {}
  const settled = new Promise<void>((resolve) => {
    settle = resolve
  })

  const handleTab = (tab: chrome.tabs.Tab) => {
    if (tab.favIconUrl) latestFavIconUrl = tab.favIconUrl
    if (tab.status !== "complete") return
    if (latestFavIconUrl) {
      settle()
    } else if (faviconTimer == null) {
      // The favicon is reported after the load completes; keep waiting.
      clearTimeout(loadTimer)
      faviconTimer = setTimeout(settle, FETCH_ICON_FAVICON_WAIT_MS)
    }
  }

  const onUpdated = (
    id: number,
    changeInfo: chrome.tabs.OnUpdatedInfo,
    tab: chrome.tabs.Tab,
  ) => {
    // Events that arrive before the window is created are ignored here and
    // caught up by reading the tab state right after creation.
    if (tabId == null || id !== tabId) return
    // A navigation (e.g. a client-side redirect) invalidates the favicon of
    // the previous page; the tab snapshot below restores it if still valid.
    if (changeInfo.url != null) latestFavIconUrl = undefined
    handleTab(tab)
  }

  chrome.tabs.onUpdated.addListener(onUpdated)
  let windowId: number | undefined
  try {
    loadTimer = setTimeout(() => {
      console.warn("fetchIconUrl timeout", url)
      settle()
    }, FETCH_ICON_LOAD_TIMEOUT_MS)
    const w = await chrome.windows.create({
      url: toUrl({
        searchUrl: url,
        selectionText: "test",
      }),
      state: "minimized",
    })
    windowId = w?.id
    tabId = w?.tabs?.[0]?.id
    if (tabId == null) {
      settle()
    } else {
      handleTab(await chrome.tabs.get(tabId))
    }
    await settled
  } catch (e) {
    console.warn("fetchIconUrl failed", url, e)
  } finally {
    clearTimeout(loadTimer)
    clearTimeout(faviconTimer)
    chrome.tabs.onUpdated.removeListener(onUpdated)
    if (windowId != null) {
      await closeWindow(windowId, "fetchIconUrl close window")
    }
  }

  if (latestFavIconUrl) {
    return failsafe(url, latestFavIconUrl)
  }
  if (isPrivateHost(url)) {
    // Do not disclose private host names to the external favicon service.
    throw new Error(`favicon not reported: ${url}`)
  }
  console.warn("favicon not reported, use fallback", url)
  return getGoogleFaviconUrl(url)
}

export type OpenPopupProps = {
  commandId: string
  url: string | UrlParam
  top: number
  left: number
  width: number | undefined
  height: number | undefined
  type: POPUP_TYPE
  windowState?: WINDOW_STATE
}

export type OpenPopupsProps = {
  commandId: string
  urls: string[]
  top: number
  left: number
  width: number | undefined
  height: number | undefined
  type: POPUP_TYPE
  windowState?: WINDOW_STATE
}

export type OpenPopupAndClickProps = OpenPopupProps & {
  selector: string
}

export type OpenTabProps = {
  url: string | UrlParam
  active: boolean
}

export type OpenTabsProps = {
  urls: string[]
  // Activates the first tab when true.
  active: boolean
}

type OpenResult = {
  tabId: number | undefined
  clipboardText: string
}

/**
 * Adjust window position to fit within screen bounds
 * @param {number} top - Initial top position
 * @param {number} left - Initial left position
 * @param {number} width - Window width
 * @param {number} height - Window height
 * @param {ScreenSize} screen - Screen size information
 * @param {number} [offset=0] - Offset multiplier for multiple windows
 * @returns {{ top: number; left: number }} Adjusted position
 */
const adjustWindowPosition = (
  top: number,
  left: number,
  width: number | undefined,
  height: number | undefined,
  screen: ScreenSize,
  offset: number = 0,
): { top: number; left: number } => {
  let t = top + POPUP_OFFSET * offset
  let l = left + POPUP_OFFSET * offset

  // Use default height and width if not provided or invalid
  const _height = height && height > 0 ? height : PopupOption.height
  const _width = width && width > 0 ? width : PopupOption.width

  if (screen.height < t + _height - screen.top) {
    t =
      Math.floor((screen.height - _height) / 2) +
      screen.top +
      POPUP_OFFSET * offset
  }
  if (screen.width < l + _width - screen.left) {
    l =
      Math.floor((screen.width - _width) / 2) +
      screen.left +
      POPUP_OFFSET * offset
  }

  return { top: t, left: l }
}

/**
 * Update service worker data with window information
 * @param {chrome.windows.Window[]} windows - Array of windows to update
 * @param {string} commandId - Command ID
 * @param {number | undefined} currentWindowId - Current window ID
 * @param {POPUP_TYPE} type - Popup type
 */
const updateServiceWorkerData = async (
  windows: chrome.windows.Window[],
  commandId: string,
  currentWindowId: number | undefined,
  type: POPUP_TYPE,
) => {
  if (windows?.length > 0) {
    if (type === POPUP_TYPE.POPUP) {
      // Use WindowStackManager for popup windows with batch operation
      const windowsToAdd = windows
        .filter((window) => window.id && currentWindowId !== undefined)
        .map((window) => ({
          window: {
            id: window.id!,
            commandId,
            srcWindowId: currentWindowId!,
          },
          parentWindowId: currentWindowId!,
        }))

      if (windowsToAdd.length > 0) {
        await WindowStackManager.addWindows(windowsToAdd)
      }
    } else {
      // Keep existing logic for normal windows
      const layer = windows.map((w) => ({
        id: w.id,
        commandId,
        srcWindowId: currentWindowId,
      })) as WindowLayer

      await ServiceWorkerData.update(() => ({
        normalWindows: layer,
      }))
    }
  }
}

/**
 * Update network request rules for specified tabs
 * @param {number[]} tabIds - Array of tab IDs to update rules for
 */
const updateRules = async (tabIds: number[]) => {
  const oldRules = await chrome.declarativeNetRequest.getSessionRules()
  const oldRuleIds = oldRules.map((rule) => rule.id)
  chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: oldRuleIds,
    addRules: [
      {
        id: 1,
        priority: 1,
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          responseHeaders: [
            {
              header: "Content-Disposition",
              operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
            },
            {
              header: "Content-Type",
              operation: chrome.declarativeNetRequest.HeaderOperation.SET,
              value: "image/jpeg",
            },
          ],
        },
        condition: {
          tabIds,
          resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME],
          responseHeaders: [
            {
              header: "content-disposition",
              values: ["attachment*jpg*"],
            },
            {
              header: "content-disposition",
              values: ["attachment*jpeg*"],
            },
          ],
        },
      },
      {
        id: 2,
        priority: 2,
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          responseHeaders: [
            {
              header: "Content-Disposition",
              operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
            },
            {
              header: "Content-Type",
              operation: chrome.declarativeNetRequest.HeaderOperation.SET,
              value: "image/png",
            },
          ],
        },
        condition: {
          tabIds,
          resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME],
          responseHeaders: [
            {
              header: "content-disposition",
              values: ["attachment*png*"],
            },
          ],
        },
      },
      {
        id: 3,
        priority: 3,
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          responseHeaders: [
            {
              header: "Content-Disposition",
              operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
            },
            {
              header: "Content-Type",
              operation: chrome.declarativeNetRequest.HeaderOperation.SET,
              value: "application/pdf",
            },
          ],
        },
        condition: {
          tabIds,
          resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME],
          responseHeaders: [
            {
              header: "content-disposition",
              values: ["attachment*pdf*"],
            },
          ],
        },
      },
    ],
  })
}

/** Read clipboard text through the shared offscreen document. */
export const readClipboard = async (): Promise<{
  clipboardText: string
  err?: string
}> => {
  const result = await readOffscreenClipboard()
  return { clipboardText: result.data ?? "", err: result.err }
}

/** Read clipboard text only when the URL refers to the clipboard. */
const readClipboardIfNeeded = async (
  url: string | UrlParam,
): Promise<{ clipboardText: string; err?: string }> =>
  needsClipboard(url) ? readClipboard() : { clipboardText: "" }

/** Notify the user in the given tab that reading the clipboard failed. */
export const showClipboardErrorToast = async (tabId: number): Promise<void> => {
  await Ipc.ensureConnection(tabId)
  await Ipc.sendTab<ShowToastParam>(tabId, TabCommand.showToast, {
    title: t("clipboard_error_title"),
    description: t("clipboard_error_description"),
    action: t("clipboard_error_action"),
  })
}

/**
 * Resolve the size, position and state of a window to create.
 * A maximized or fullscreen window ignores the size and position.
 */
const toWindowBounds = (
  windowState: WINDOW_STATE | undefined,
  bounds: { top: number; left: number; width?: number; height?: number },
): Pick<
  chrome.windows.CreateData,
  "top" | "left" | "width" | "height" | "state"
> => {
  const state =
    windowState === WINDOW_STATE.FULLSCREEN
      ? "fullscreen"
      : windowState === WINDOW_STATE.MAXIMIZED
        ? "maximized"
        : undefined
  if (state) {
    return {
      top: undefined,
      left: undefined,
      width: undefined,
      height: undefined,
      state,
    }
  }
  return { ...bounds, state }
}

/**
 * Reapply fullscreen to the created windows, as macOS may require it after
 * window creation.
 */
const reapplyFullscreen = async (
  windows: chrome.windows.Window[],
  windowState: WINDOW_STATE | undefined,
): Promise<void> => {
  if (windowState !== WINDOW_STATE.FULLSCREEN) return
  await Promise.all(
    windows.map((w) =>
      chrome.windows
        .update(w.id!, { state: "fullscreen" })
        .catch((e) => console.error(e)),
    ),
  )
}

export const openPopupWindow = async (
  param: OpenPopupProps,
): Promise<OpenResult> => {
  const { top, left, width, height, url } = param
  let current: chrome.windows.Window

  try {
    current = await chrome.windows.getCurrent()
  } catch (e) {
    current = { id: undefined, incognito: false } as chrome.windows.Window
  }

  const screenSize = await getScreenSize({ top, left })

  const type = param.type ?? POPUP_TYPE.POPUP
  const position = adjustWindowPosition(top, left, width, height, screenSize)

  const clipboard = await readClipboardIfNeeded(url)
  const window = (await chrome.windows.create({
    url: toUrl(url, clipboard.clipboardText),
    type,
    ...toWindowBounds(param.windowState, { ...position, width, height }),
    incognito: current.incognito,
  }))!
  await reapplyFullscreen([window], param.windowState)

  if (clipboard.err) {
    await showClipboardErrorToast(window.tabs?.[0].id as number)
  }

  await updateServiceWorkerData([window], param.commandId, current.id, type)
  if (window.tabs?.[0]?.id) {
    updateRules([window.tabs[0].id])
  }

  return {
    tabId: window.tabs?.[0]?.id,
    clipboardText: clipboard.clipboardText,
  }
}

export const openPopupWindowMultiple = async (
  param: OpenPopupsProps,
): Promise<number[]> => {
  const { top, left, width, height } = param
  let current: chrome.windows.Window
  try {
    current = await chrome.windows.getCurrent()
  } catch (e) {
    current = { id: undefined, incognito: false } as chrome.windows.Window
  }

  const type = param.type ?? POPUP_TYPE.POPUP
  const screenSize = await getScreenSize({ top, left })

  const windows = await Promise.all(
    param.urls
      .reverse()
      .map((url, idx) => {
        const position = adjustWindowPosition(
          top,
          left,
          width,
          height,
          screenSize,
          idx,
        )
        return chrome.windows.create({
          url,
          ...toWindowBounds(param.windowState, { ...position, width, height }),
          type,
          incognito: current.incognito,
        })
      })
      .filter((p): p is Promise<chrome.windows.Window> => p !== null),
  )
  await reapplyFullscreen(windows, param.windowState)

  await updateServiceWorkerData(windows, param.commandId, current.id, type)

  const tabIds = windows.reduce((tabIds, w) => {
    w.tabs?.forEach((t) => t.id && tabIds.push(t.id))
    return tabIds
  }, [] as number[])
  updateRules(tabIds)

  return tabIds
}

/**
 * Open multiple tabs next to the current tab, keeping the order of the urls.
 * @returns {Promise<number[]>} The IDs of the opened tabs.
 */
export const openTabs = async (param: OpenTabsProps): Promise<number[]> => {
  const { urls, active } = param

  let currentTab: chrome.tabs.Tab | undefined
  try {
    currentTab = await getCurrentTab()
  } catch (e) {
    console.warn("Failed to get current tab:", e)
  }

  const tabIds: number[] = []
  for (const [idx, url] of urls.entries()) {
    // Create tabs sequentially so that their order follows the urls.
    const tab = await chrome.tabs.create({
      url,
      active: active && idx === 0,
      windowId: currentTab?.windowId,
      index:
        currentTab?.index !== undefined
          ? currentTab.index + 1 + idx
          : undefined,
    })
    if (tab.id != null) tabIds.push(tab.id)
  }
  return tabIds
}

export const openTab = async (param: OpenTabProps): Promise<OpenResult> => {
  const { url, active } = param

  let currentTab: chrome.tabs.Tab | undefined
  try {
    currentTab = await getCurrentTab()
  } catch (e) {
    console.warn("Failed to get current tab:", e)
  }

  const clipboard = await readClipboardIfNeeded(url)
  const tab = await chrome.tabs.create({
    url: toUrl(url, clipboard.clipboardText),
    active,
    windowId: currentTab?.windowId,
    index: currentTab?.index !== undefined ? currentTab.index + 1 : undefined,
  })

  if (clipboard.err) {
    // A background tab is not visible, so notify in the tab the user is on.
    const toastTabId = active ? tab.id : (currentTab?.id ?? tab.id)
    await showClipboardErrorToast(toastTabId as number)
  }

  return {
    tabId: tab.id as number,
    clipboardText: clipboard.clipboardText,
  }
}

/**
 * Get the current tab.
 * @returns {Promise<chrome.tabs.Tab>}
 */
export async function getCurrentTab(): Promise<chrome.tabs.Tab | undefined> {
  const queryOptions = { active: true, lastFocusedWindow: true }
  const [tab] = await chrome.tabs.query(queryOptions)
  return tab
}

/**
 * Open the options page, reusing an existing options page tab if any.
 * A tab in the last focused window is preferred over tabs in other windows.
 * @param path - The options page path. It may include a query and a hash.
 * @param excludeTabId - A tab not to reuse, e.g. one that is being closed.
 * @returns The tab showing the options page, whether it was newly created,
 * and whether a loaded options page was only brought to the front, so that
 * the page does not load again.
 */
export async function openOptionPage(
  path: string = OPTION_PAGE_PATH,
  excludeTabId?: number,
): Promise<{
  tab: chrome.tabs.Tab | undefined
  created: boolean
  reused: boolean
}> {
  const optionPageUrl = chrome.runtime.getURL(OPTION_PAGE_PATH)
  const [tabs, currentTab] = await Promise.all([
    chrome.tabs.query({}),
    getCurrentTab(),
  ])
  // A tab that is still loading has its destination only in pendingUrl.
  const candidates = tabs.filter(
    (t) =>
      t.id !== excludeTabId &&
      (t.pendingUrl || t.url)?.startsWith(optionPageUrl),
  )
  const existing =
    candidates.find((t) => t.windowId === currentTab?.windowId) ?? candidates[0]
  if (existing?.id == null) {
    const tab = await chrome.tabs.create({ url: path })
    return { tab, created: true, reused: false }
  }
  // Navigate only when parameters are given, to keep the current page state.
  const navigates = path !== OPTION_PAGE_PATH
  const props: chrome.tabs.UpdateProperties = { active: true }
  if (navigates) props.url = chrome.runtime.getURL(path)
  const tab = await chrome.tabs.update(existing.id, props)
  await chrome.windows.update(existing.windowId, { focused: true })
  // A tab still loading the page reads the page's state as it loads.
  const reused =
    !navigates && existing.status === "complete" && !existing.pendingUrl
  return { tab: tab ?? existing, created: false, reused }
}

/**
 * Close a window.
 * @param windowId - The ID of the window to close.
 * @param log - The log message to print.
 * @returns A promise that resolves when the window is closed.
 */
export async function closeWindow(
  windowId: number,
  log?: string,
): Promise<void> {
  try {
    await chrome.windows.remove(windowId)
  } catch (e) {
    console.warn(log, e)
  }
}

export type OpenSidePanelProps = {
  url: string | UrlParam
  tabId?: number
  isLinkCommand?: boolean
}

export type UpdateSidePanelUrlProps = {
  url: string
  tabId: number
}

// Orders the openSidePanel() calls that opened the side panel, and the
// closes of the side panel.
// Kept in memory only: if the service worker stops while the clipboard is
// read, the call in progress is lost with it, so no call is left to order.
let sidePanelSeq = 0
// Per tab ID, the sequence number of the latest call that set the page of
// the side panel, or of the latest close.
const sidePanelSettledSeqs = new Map<number, number>()

const markSidePanelSettled = (tabId: number, seq: number): void => {
  if ((sidePanelSettledSeqs.get(tabId) ?? 0) < seq) {
    sidePanelSettledSeqs.set(tabId, seq)
  }
}

/**
 * Whether a later call has set the page of the side panel, or the side panel
 * has been closed, since the call of the sequence number opened it.
 */
const isSidePanelSuperseded = (tabId: number, seq: number): boolean =>
  (sidePanelSettledSeqs.get(tabId) ?? 0) > seq

/**
 * Record that the side panel of the tab was closed, so that a call still
 * reading the clipboard does not set its page or register the tab as open.
 */
export const markSidePanelClosed = (tabId: number): void => {
  markSidePanelSettled(tabId, ++sidePanelSeq)
}

/**
 * Forget the side panel calls of a removed tab, so that the map does not
 * grow with every tab.
 */
export const forgetSidePanelGeneration = (tabId: number): void => {
  sidePanelSettledSeqs.delete(tabId)
}

/**
 * Open a side panel with the specified URL (service worker context only)
 * @param {OpenSidePanelProps} param - Parameters for opening the side panel
 * @param {boolean} alreadyOpened - True if the side panel was already opened
 * for the tab (see services/sidePanelPreOpen.ts). Then only the page is set,
 * because open() fails without the user gesture.
 * @returns The tab ID and the URL shown in the side panel, or no tab ID when
 * there is no tab to open it for, or when, while the clipboard was read, a
 * later call for the same tab set its page or the side panel was closed.
 */
export const openSidePanel = async (
  param: OpenSidePanelProps,
  alreadyOpened = false,
): Promise<{ tabId: number; url: string } | { tabId: undefined }> => {
  const { url, tabId } = param

  if (!isSidePanelSupported()) {
    throw new Error("Side panel API is not supported in this browser")
  }

  if (!tabId) {
    console.warn("No valid tab ID for side panel")
    return {
      tabId: undefined,
    }
  }

  // The clipboard is read here, through the offscreen document, as for the
  // popups: the page can't read it once the side panel has the focus, e.g.
  // when the side panel was pre-opened for a shortcut.
  // Reading the clipboard takes time, and open() must be called within the
  // user gesture. So the side panel opens with the relay page first, and the
  // page is set once the clipboard is read.
  const withClipboard = needsClipboard(url)
  const directUrl = withClipboard ? undefined : toUrl(url)
  const firstPath =
    directUrl == null
      ? SIDE_PANEL_RELAY_PATH
      : toSidePanelPath(directUrl, tabId)

  if (alreadyOpened) {
    // With the clipboard, the page shown until it is read is the one the
    // pre-open set: the relay page, or, when the side panel was already
    // open, the page it showed (see services/sidePanelPreOpen.ts).
    if (directUrl != null) {
      await chrome.sidePanel.setOptions({
        tabId,
        path: firstPath,
        enabled: true,
      })
    }
  } else {
    // Do not await setOptions(), to keep the user gesture for open().
    chrome.sidePanel
      .setOptions({ tabId, path: firstPath, enabled: true })
      .catch((e) => console.warn("Failed to set the side panel options:", e))
    try {
      await chrome.sidePanel.open({ tabId })
    } catch (e) {
      console.error("Failed to open side panel:", e)
      throw e
    }
  }
  // Numbered only once the side panel is open: a later call that fails to
  // open it does not drop this one.
  const seq = ++sidePanelSeq
  if (directUrl != null) {
    markSidePanelSettled(tabId, seq)
    return { tabId, url: directUrl }
  }

  const clipboard = await readClipboard()
  // While the clipboard was read, a later command for this tab set its page,
  // which must stay, or the user closed the side panel. This call is dropped,
  // its clipboard error included.
  if (isSidePanelSuperseded(tabId, seq)) {
    return { tabId: undefined }
  }
  if (clipboard.err) {
    showClipboardErrorToast(tabId).catch((e) =>
      console.warn("Failed to show the clipboard error:", e),
    )
  }
  const resolved = toUrl(url, clipboard.clipboardText)
  await chrome.sidePanel.setOptions({
    tabId,
    path: toSidePanelPath(resolved, tabId),
    enabled: true,
  })
  markSidePanelSettled(tabId, seq)
  return { tabId, url: resolved }
}

const SIDE_PANEL_CLOSE_ANIMATION = 1000

/**
 * Close the side panel for the specified tab
 * @param {number} tabId - The ID of the tab to close the side panel for
 * @param {() => boolean} shouldDisable - Checked after the close animation.
 * Return false to keep the side panel enabled, e.g. when it was opened again
 * while closing.
 * @returns {Promise<void>} A promise that resolves when the side panel is closed
 */
export const closeSidePanel = async (
  tabId: number,
  shouldDisable: () => boolean = () => true,
): Promise<void> => {
  if (!isSidePanelSupported()) return
  // close() is detected separately because it is newer than open(). When it
  // is unavailable, setOptions({ enabled: false }) below closes the panel by
  // itself, so there is no close animation to wait for.
  if (isSidePanelCloseSupported()) {
    try {
      await chrome.sidePanel.close({ tabId: tabId })
    } catch (e) {
      console.warn("Failed to close side panel:", e)
    }
    // Wait for the side panel close animation to finish before disabling it to prevent visual glitches.
    await sleep(SIDE_PANEL_CLOSE_ANIMATION)
  }
  if (!shouldDisable()) return
  try {
    await chrome.sidePanel.setOptions({
      tabId: tabId,
      enabled: false,
    })
  } catch (e) {
    console.warn("Failed to disable side panel:", e)
  }
}

/**
 * Update the side panel URL for the specified tab
 * @param {UpdateSidePanelUrlProps} param - Parameters containing URL and tab ID
 * @returns {Promise<void>} A promise that resolves when the URL is updated
 */
export const updateSidePanelUrl = async (
  param: UpdateSidePanelUrlProps,
): Promise<void> => {
  const { url, tabId } = param

  if (!isSidePanelSupported()) {
    throw new Error("Side panel API is not supported in this browser")
  }

  try {
    // Update the side panel URL
    await chrome.sidePanel.setOptions({
      tabId: tabId,
      path: toSidePanelPath(url, tabId),
      enabled: true,
    })
    // console.debug("[updateSidePanelUrl] Updated:", { tabId, url })
  } catch (error) {
    console.error("[updateSidePanelUrl] Failed:", error)
    throw error
  }
}

export type SidePanelRelayFallbackProps = {
  url: string
  tabId: number
}

/**
 * Show the URL in the side panel by setting it as `path` directly.
 * Called by the relay page when the browser does not allow it to navigate to
 * a web URL (e.g. Chrome). Such browsers accept a web URL as `path`, so the
 * relay page is skipped from now on.
 * @param {SidePanelRelayFallbackProps} param - The target URL and tab ID.
 * @returns {Promise<void>} A promise that resolves when the URL is set.
 */
export const setSidePanelUrlDirectly = async (
  param: SidePanelRelayFallbackProps,
): Promise<void> => {
  const { url, tabId } = param

  if (!isSidePanelSupported()) {
    throw new Error("Side panel API is not supported in this browser")
  }

  await chrome.sidePanel.setOptions({
    tabId,
    path: url,
    enabled: true,
  })
  // Remember the direct mode only after setOptions succeeds, so that a failure
  // does not lock later calls into the direct mode. The storage write happens
  // after the page is set, so it does not delay showing the page.
  await markDirectUrlSupported()
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  adjustWindowPosition,
}
