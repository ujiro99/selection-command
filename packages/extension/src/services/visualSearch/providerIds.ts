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
