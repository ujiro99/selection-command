import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import type { HoverCardAttempt, HoverCardErrorKind } from "./types"

/**
 * User actions on a hover card.
 * - translate_site: opened the translation site (Google Translate).
 * - picture_in_picture: moved the content into Picture-in-Picture.
 * - opera_ai_settings: opened the settings of Opera's on-device AI.
 */
export type HoverCardAction =
  "translate_site" | "picture_in_picture" | "opera_ai_settings"

// GA4 truncates parameter values at 100 characters.
const MAX_PARAM_LENGTH = 100

/**
 * Compact form of the backends tried, in order,
 * e.g. "chromeTranslator:unsupported>translateSite:ok".
 */
const summarizeAttempts = (attempts: HoverCardAttempt[]): string =>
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
    downloaded: String(r.downloaded),
    elapsed_ms: Math.round(r.elapsedMs),
  })
}

export function reportHoverCardAction(action: HoverCardAction) {
  void sendEvent(ANALYTICS_EVENTS.HOVER_CARD_ACTION, {
    event_label: action,
  })
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  summarizeAttempts,
}
