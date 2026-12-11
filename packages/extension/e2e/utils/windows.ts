import type { BrowserContext, Page, Worker } from "@playwright/test"

export type TabWindowInfo = {
  tabId: number
  windowId: number
  /** Type of the window that holds the tab: "normal", "popup", ... */
  windowType: string
  /** Whether the tab is the active one of its window. */
  active: boolean
}

export const getServiceWorker = async (
  context: BrowserContext,
): Promise<Worker> => {
  const [sw] = context.serviceWorkers()
  return sw ?? (await context.waitForEvent("serviceworker"))
}

/**
 * Returns the tab and window that show the given page, looked up by its URL
 * through the chrome.tabs API of the service worker.
 * Retries for a while, as the page may still be redirecting, and chrome.tabs
 * can lag behind the URL Playwright reports.
 */
export const getTabWindowInfo = async (
  context: BrowserContext,
  page: Page,
  timeout = 5_000,
): Promise<TabWindowInfo> => {
  const sw = await getServiceWorker(context)
  const deadline = Date.now() + timeout
  for (;;) {
    const url = page.url()
    const info = await sw.evaluate(async (url) => {
      const tabs = await chrome.tabs.query({})
      const tab = tabs.find((t) => t.url === url || t.pendingUrl === url)
      if (!tab?.id) return null
      const w = await chrome.windows.get(tab.windowId)
      return {
        tabId: tab.id,
        windowId: tab.windowId,
        windowType: w.type!,
        active: tab.active,
      }
    }, url)
    if (info) return info
    if (Date.now() > deadline) throw new Error(`tab not found: ${url}`)
    await page.waitForTimeout(100)
  }
}

/**
 * Runs the service worker's chrome.windows.onFocusChanged handler as if the
 * focus moved to the given window. In headless Chrome every window reports
 * focused, so focusing a window does not fire the event by itself.
 */
export const simulateWindowFocus = async (
  context: BrowserContext,
  windowId: number,
): Promise<void> => {
  const sw = await getServiceWorker(context)
  await sw.evaluate(async (windowId) => {
    const workerGlobal = globalThis as typeof globalThis & {
      __e2eHandleWindowFocusChanged: (windowId: number) => Promise<void>
    }
    await workerGlobal.__e2eHandleWindowFocusChanged(windowId)
  }, windowId)
}
