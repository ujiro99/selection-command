/**
 * Ids of the hover card providers this version knows. Kept apart from the
 * providers, which render with React, so that the content script and the
 * settings schema can use it.
 */
export const HOVER_CARD_PROVIDER_IDS = ["translate", "currency"] as const

export type HoverCardProviderId = (typeof HOVER_CARD_PROVIDER_IDS)[number]

/** Whether this version knows the provider, e.g. of a synced command. */
export const isKnownHoverCardProvider = (
  id: unknown,
): id is HoverCardProviderId =>
  HOVER_CARD_PROVIDER_IDS.includes(id as HoverCardProviderId)
