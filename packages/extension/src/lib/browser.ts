/**
 * Browser detection, independent of the store the extension came from.
 * Works in both window and service worker contexts.
 */

type BrowserBrand = { brand: string; version: string }

type NavigatorWithUAData = Navigator & {
  userAgentData?: { brands?: BrowserBrand[] }
}

const getNavigator = (): NavigatorWithUAData | undefined =>
  globalThis.navigator as NavigatorWithUAData | undefined

/**
 * Browser brands from navigator.userAgentData, GREASE entries included.
 * @returns {BrowserBrand[]} The brands, or an empty array when unavailable.
 */
export function getBrowserBrands(): BrowserBrand[] {
  return getNavigator()?.userAgentData?.brands ?? []
}

/**
 * Whether the browser is Microsoft Edge, whichever store the extension came
 * from (#692). Edge opens its internal pages under edge:// instead of
 * chrome://.
 * @returns {boolean} True on Microsoft Edge.
 */
export function isEdgeBrowser(): boolean {
  const brands = getBrowserBrands()
  if (brands.length > 0) {
    return brands.some(({ brand }) => brand === "Microsoft Edge")
  }
  // userAgentData is missing in some contexts; Edge's user agent has "Edg/".
  return /\bEdg\//.test(getNavigator()?.userAgent ?? "")
}

/**
 * Whether the browser is Opera, whose on-device AI is set up in its own
 * settings before its Translator API can translate.
 * @returns {boolean} True on Opera.
 */
export function isOperaBrowser(): boolean {
  const brands = getBrowserBrands()
  if (brands.length > 0) {
    return brands.some(({ brand }) => /\bOpera\b/.test(brand))
  }
  // Opera's user agent has "OPR/".
  return /\bOPR\//.test(getNavigator()?.userAgent ?? "")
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
