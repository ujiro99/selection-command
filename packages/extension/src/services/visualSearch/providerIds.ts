/**
 * Ids of visual search providers this version supports. Kept separate from
 * provider implementations so schemas, guards, and UI code can import them
 * without pulling in network or DNR logic.
 */
export const VISUAL_SEARCH_PROVIDER_IDS = [
  "googleLens",
  "yandexImages",
  "bingVisualSearch",
] as const

export type VisualSearchProviderId = (typeof VISUAL_SEARCH_PROVIDER_IDS)[number]

/**
 * Whether the value is a known visual search provider ID.
 */
export const isVisualSearchProvider = (
  id: unknown,
): id is VisualSearchProviderId =>
  VISUAL_SEARCH_PROVIDER_IDS.includes(id as VisualSearchProviderId)

/**
 * Default command titles and icons for each visual search provider.
 * Google Lens leaves `iconUrl` empty here so callers fall back to
 * VISUAL_SEARCH_DEFAULT_ICON_URL without creating a circular import with schema.ts.
 */
export const VISUAL_SEARCH_PROVIDER_DEFAULTS: Record<
  VisualSearchProviderId,
  { title: string; iconUrl: string }
> = {
  googleLens: {
    title: "Google Lens",
    iconUrl: "",
  },
  yandexImages: {
    title: "Yandex Images",
    iconUrl: "https://yandex.com/favicon.ico",
  },
  bingVisualSearch: {
    title: "Bing Visual Search",
    iconUrl: "https://www.bing.com/favicon.ico",
  },
}
