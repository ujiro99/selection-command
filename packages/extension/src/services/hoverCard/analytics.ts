import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { HOVER_CARD_WINDOW_PATH } from "./window"
import type { HoverCardAttempt, HoverCardErrorKind } from "./types"

/** Where the hover card is shown: on the menu, or in the kept window. */
export type HoverCardSurface = "card" | "window"

/**
 * User actions on a hover card.
 * - keep: reopened as a window that stays open.
 * - activate: clicked to allow a model download.
 * - translate_site: opened the translation site (Google Translate).
 * - word_lookup_hint: opened the settings to turn on the dictionary.
 * - picture_in_picture: moved the kept window into Picture-in-Picture.
 */
export type HoverCardAction =
  | "keep"
  | "activate"
  | "translate_site"
  | "word_lookup_hint"
  | "picture_in_picture"

// GA4 truncates parameter values at 100 characters.
const MAX_PARAM_LENGTH = 100

export const currentHoverCardSurface = (): HoverCardSurface =>
  typeof location !== "undefined" &&
  location.pathname.endsWith(`/${HOVER_CARD_WINDOW_PATH}`)
    ? "window"
    : "card"

/**
 * Compact form of the backends tried, in order,
 * e.g. "chromeTranslator:unsupported>translateSite:ok".
 */
export const summarizeAttempts = (attempts: HoverCardAttempt[]): string =>
  attempts
    .map((a) => {
      const outcome =
        a.outcome === "succeeded"
          ? "ok"
          : a.outcome === "skipped"
            ? "skip"
            : (a.error ?? "failed")
      return `${a.backendId}:${outcome}`
    })
    .join(">")
    .slice(0, MAX_PARAM_LENGTH)

export type HoverCardResultReport = {
  provider: string
  /** The backend that produced the result; absent on an error. */
  backendId?: string
  /** "success", or the kind of the error shown. */
  result: "success" | HoverCardErrorKind
  attempts: HoverCardAttempt[]
  sourceLanguage?: string
  targetLanguage: string
  /** Whether a translation model was downloaded for this result. */
  downloaded: boolean
  elapsedMs: number
}

/**
 * Report the outcome of a hover card load: which backend was used, or
 * where it failed. Never includes the selected text.
 */
export function reportHoverCardResult(r: HoverCardResultReport) {
  void sendEvent(ANALYTICS_EVENTS.HOVER_CARD_RESULT, {
    provider: r.provider,
    backend: r.backendId ?? "",
    result: r.result,
    attempts: summarizeAttempts(r.attempts),
    source_language: r.sourceLanguage ?? "",
    target_language: r.targetLanguage,
    downloaded: String(r.downloaded),
    elapsed_ms: Math.round(r.elapsedMs),
    surface: currentHoverCardSurface(),
  })
}

export function reportHoverCardAction(action: HoverCardAction) {
  void sendEvent(ANALYTICS_EVENTS.HOVER_CARD_ACTION, {
    event_label: action,
    surface: currentHoverCardSurface(),
  })
}
