/**
 * Chrome Web Store listing URLs for the extension.
 * Centralized here so that both the extension and hub packages
 * link to the same store entry.
 */
export const CHROME_WEB_STORE_ID = "nlnhbibaommoelemmdfnkjkgoppkohje"
export const CHROME_WEB_STORE_URL = `https://chromewebstore.google.com/detail/${CHROME_WEB_STORE_ID}`
export const CHROME_WEB_STORE_SUPPORT_URL = `${CHROME_WEB_STORE_URL}/support`
export const CHROME_WEB_STORE_REVIEWS_URL = `${CHROME_WEB_STORE_URL}/reviews`

/**
 * Extension ID (CRX ID) on Microsoft Edge Add-ons (#692), as Partner Center
 * shows it. Edge Add-ons assigns its own ID, different from the Chrome Web
 * Store one. Set to null to send Edge Add-ons installs to the Chrome Web
 * Store pages instead.
 */
export const EDGE_ADDONS_ID: string | null = "apcfncidklcgkdcjbmcoiiokahbebjgf"

/**
 * Edge Add-ons listing URL. Reviews and the support contact are shown on the
 * listing page itself, so the same URL serves both.
 * @param id Extension ID on Edge Add-ons.
 */
export const edgeAddonsUrl = (id: string): string =>
  `https://microsoftedge.microsoft.com/addons/detail/${id}`
