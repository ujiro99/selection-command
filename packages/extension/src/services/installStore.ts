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
type InstallStore = "cws" | "edge" | "unknown"

// Update URL hosts that each store adds to the installed manifest.
// Used only when the extension ID does not match a known one, e.g. the first
// Edge Add-ons release, shipped before its ID is known.
const UPDATE_URL_HOSTS: Record<string, InstallStore> = {
  "clients2.google.com": "cws",
  "edge.microsoft.com": "edge",
}

const getUpdateUrl = (): string | undefined => {
  try {
    return chrome.runtime?.getManifest?.()?.update_url
  } catch {
    return undefined
  }
}

/**
 * Detect the store from an extension ID and a manifest update_url.
 * A null EDGE_ADDONS_ID never matches, as the ID is a string or undefined.
 * @param {string | undefined} id The extension ID.
 * @param {() => string | undefined} readUpdateUrl Reads the manifest's
 *   update_url. Called only when the ID does not match a known one.
 * @returns {InstallStore} The store.
 */
function getInstallStore(
  id: string | undefined,
  readUpdateUrl: () => string | undefined,
): InstallStore {
  if (id === CHROME_WEB_STORE_ID) return "cws"
  if (id === EDGE_ADDONS_ID) return "edge"
  const updateUrl = readUpdateUrl()
  if (!updateUrl) return "unknown"
  try {
    return UPDATE_URL_HOSTS[new URL(updateUrl).hostname] ?? "unknown"
  } catch {
    return "unknown"
  }
}

let currentStore: InstallStore | undefined

/**
 * The store this extension was installed from. It never changes while the
 * extension runs, so it is detected once per context.
 * Works in the service worker, content scripts and extension pages.
 * @returns {InstallStore} The store.
 */
export function getCurrentInstallStore(): InstallStore {
  currentStore ??= getInstallStore(chrome.runtime?.id, getUpdateUrl)
  return currentStore
}

type StoreUrls = {
  /** Page where users write a review. */
  reviews: string
  /** Page where users contact the developer. */
  support: string
}

/**
 * Store pages to send users to, for the store they installed from.
 * Edge Add-ons installs get the Chrome Web Store pages while EDGE_ADDONS_ID
 * is null, as before #692.
 * @param {InstallStore} store The store. Defaults to this extension's.
 * @returns {StoreUrls} The URLs, without tracking parameters.
 */
export function getStoreUrls(
  store: InstallStore = getCurrentInstallStore(),
): StoreUrls {
  if (store === "edge" && EDGE_ADDONS_ID != null) {
    const listing = edgeAddonsUrl(EDGE_ADDONS_ID)
    return { reviews: listing, support: listing }
  }
  return {
    reviews: CHROME_WEB_STORE_REVIEWS_URL,
    support: CHROME_WEB_STORE_SUPPORT_URL,
  }
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  getInstallStore,
}
