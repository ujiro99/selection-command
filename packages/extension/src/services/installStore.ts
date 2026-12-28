import {
  CHROME_WEB_STORE_ID,
  CHROME_WEB_STORE_REVIEWS_URL,
  CHROME_WEB_STORE_SUPPORT_URL,
  EDGE_ADDONS_ID,
  edgeAddonsUrl,
} from "@shared"

/**
 * The store the extension was installed from (#692).
 * - "cws": Chrome Web Store (on any Chromium-based browser, Edge included)
 * - "edge": Microsoft Edge Add-ons
 * - "unknown": unpacked builds, self-hosted installs or anything else
 */
export type InstallStore = "cws" | "edge" | "unknown"

export const INSTALL_STORE = {
  CWS: "cws",
  EDGE: "edge",
  UNKNOWN: "unknown",
} as const satisfies Record<string, InstallStore>

// Update URL hosts that each store adds to the installed manifest.
// Used only when the extension ID does not match a known one, e.g. the first
// Edge Add-ons release, shipped before its ID is known.
const UPDATE_URL_HOSTS: Record<string, InstallStore> = {
  "clients2.google.com": INSTALL_STORE.CWS,
  "edge.microsoft.com": INSTALL_STORE.EDGE,
}

const getUpdateUrl = (): string | undefined => {
  try {
    return chrome.runtime?.getManifest?.()?.update_url
  } catch {
    return undefined
  }
}

/**
 * Detect the store the extension was installed from.
 * Works in the service worker, content scripts and extension pages.
 * @param {string | undefined} id The extension ID. Defaults to this one.
 * @param {string | undefined} updateUrl The manifest's update_url. Defaults
 *   to this extension's.
 * @returns {InstallStore} The store.
 */
export function getInstallStore(
  id: string | undefined = chrome.runtime?.id,
  updateUrl: string | undefined = getUpdateUrl(),
): InstallStore {
  if (id === CHROME_WEB_STORE_ID) return INSTALL_STORE.CWS
  if (EDGE_ADDONS_ID != null && id === EDGE_ADDONS_ID) {
    return INSTALL_STORE.EDGE
  }
  if (!updateUrl) return INSTALL_STORE.UNKNOWN
  try {
    const hostname = new URL(updateUrl).hostname
    return UPDATE_URL_HOSTS[hostname] ?? INSTALL_STORE.UNKNOWN
  } catch {
    return INSTALL_STORE.UNKNOWN
  }
}

export type StoreUrls = {
  /** Page where users write a review. */
  reviews: string
  /** Page where users contact the developer. */
  support: string
}

/**
 * Store pages to send users to, for the store they installed from.
 * Edge Add-ons installs get the Chrome Web Store pages until EDGE_ADDONS_ID
 * is set, as before #692.
 * @param {InstallStore} store The store. Defaults to the detected one.
 * @returns {StoreUrls} The URLs, without tracking parameters.
 */
export function getStoreUrls(store: InstallStore = getInstallStore()): StoreUrls {
  if (store === INSTALL_STORE.EDGE && EDGE_ADDONS_ID != null) {
    const listing = edgeAddonsUrl(EDGE_ADDONS_ID)
    return { reviews: listing, support: listing }
  }
  return {
    reviews: CHROME_WEB_STORE_REVIEWS_URL,
    support: CHROME_WEB_STORE_SUPPORT_URL,
  }
}

type NavigatorWithUAData = Navigator & {
  userAgentData?: { brands?: { brand: string }[] }
}

/**
 * Whether the browser is Microsoft Edge, whichever store the extension came
 * from. Edge opens its internal pages under edge:// instead of chrome://.
 * @returns {boolean} True on Microsoft Edge.
 */
export function isEdgeBrowser(): boolean {
  const nav = globalThis.navigator as NavigatorWithUAData | undefined
  const brands = nav?.userAgentData?.brands
  if (brands && brands.length > 0) {
    return brands.some(({ brand }) => brand === "Microsoft Edge")
  }
  // userAgentData is missing in some contexts; Edge's user agent has "Edg/".
  return /\bEdg\//.test(nav?.userAgent ?? "")
}

/**
 * URL of the browser's page for extension keyboard shortcuts.
 * @returns {string} The URL.
 */
export function getExtensionShortcutsUrl(): string {
  return isEdgeBrowser()
    ? "edge://extensions/shortcuts"
    : "chrome://extensions/shortcuts"
}
