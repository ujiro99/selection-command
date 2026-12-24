/**
 * Ids of the hover card providers this version knows. Kept apart from the
 * providers, which render with React, so that the content script and the
 * settings schema can use it.
 */

/** Providers that a HOVER_CARD command saves in its hoverCardOption. */
export const HOVER_CARD_PROVIDER_IDS = ["translate", "currency"] as const

/**
 * Provider of the "Get Text Styles" commands, which run as a hover card but
 * keep their own open mode (GET_TEXT_STYLES), so that the commands saved
 * before need no migration and older versions still run them (#629). It is
 * never saved in a command.
 */
export const TEXT_STYLE_PROVIDER_ID = "textStyle"

export type HoverCardProviderId =
  (typeof HOVER_CARD_PROVIDER_IDS)[number] | typeof TEXT_STYLE_PROVIDER_ID

/** Whether this version knows the provider, e.g. of a synced command. */
export const isKnownHoverCardProvider = (
  id: unknown,
): id is HoverCardProviderId =>
  id === TEXT_STYLE_PROVIDER_ID ||
  HOVER_CARD_PROVIDER_IDS.includes(
    id as (typeof HOVER_CARD_PROVIDER_IDS)[number],
  )
