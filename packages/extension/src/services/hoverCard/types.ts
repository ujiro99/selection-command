import type React from "react"
import type { HoverCardSelection } from "./selection"

/**
 * Reasons a hover card could not produce a result.
 * - unavailable: the backend cannot run in this environment.
 * - unsupported: the input (e.g. language pair) is not supported.
 * - notFound: the input is supported but has no result,
 *   e.g. a word that is not in the dictionary.
 * - tooLong: the text is longer than the backend can handle.
 * - needsActivation: a user gesture (click) is required, e.g. for a model download.
 * - notApplicable: nothing to show (e.g. text is already in the user's language).
 * - failed: unexpected error.
 */
export type HoverCardErrorKind =
  | "unavailable"
  | "unsupported"
  | "notFound"
  | "tooLong"
  | "needsActivation"
  | "notApplicable"
  | "failed"

export class HoverCardError extends Error {
  /** The source language, when known; e.g. one that is not supported. */
  readonly sourceLanguage?: string
  /**
   * The target language, when known; with the source, the pair whose
   * language pack a click downloads ("needsActivation").
   */
  readonly targetLanguage?: string

  constructor(
    readonly kind: HoverCardErrorKind,
    message?: string,
    options?: {
      cause?: unknown
      sourceLanguage?: string
      targetLanguage?: string
    },
  ) {
    super(message ?? kind, options)
    this.name = "HoverCardError"
    this.sourceLanguage = options?.sourceLanguage
    this.targetLanguage = options?.targetLanguage
  }
}

/** What a load needs besides the text: the rest of the selection, and more. */
export type HoverCardContext = Omit<HoverCardSelection, "text"> & {
  /**
   * Language to translate into, as a BCP 47 tag (e.g. "ja", "en-US").
   * The command's setting, or the user's language by default.
   */
  targetLanguage: string
  /**
   * The command's setting of the currency to convert into, which only the
   * currency provider reads and resolves.
   */
  targetCurrency?: string
  /** Reports model download progress as a fraction between 0 and 1. */
  onProgress?: (fraction: number) => void
}

/** One concrete way to obtain a result (e.g. on-device API, web API). */
export interface HoverCardBackend<I, O> {
  id: string
  /**
   * Run only when every earlier backend was skipped or failed with one of
   * these kinds. Used for a last resort that must not replace an error the
   * user can act on, e.g. a click to download a model.
   */
  runsAfter?: HoverCardErrorKind[]
  /** Cheap check whether the backend can run at all in this environment. */
  isAvailable(ctx: HoverCardContext): Promise<boolean>
  run(
    input: I,
    opts: {
      signal: AbortSignal
      ctx: HoverCardContext
      /**
       * Reports the result so far, while the rest is loading, e.g. the
       * blocks translated first on a slow translator. The result that run
       * returns replaces it.
       */
      onPartial?: (output: O) => void
    },
  ): Promise<O>
}

/** Metadata passed to the renderer along with the result. */
export type HoverCardResultMeta = {
  backendId: string
}

/**
 * Message keys of a provider that replace the default ones, which are
 * written for the translation.
 */
export type HoverCardMessages = {
  loading?: string
  /** For a selection that the provider does not apply to. */
  empty?: string
  errors?: Partial<Record<HoverCardErrorKind, string>>
}

/** One feature shown in a hover card (translate, currency, ...). */
export interface HoverCardProvider<I, O> {
  /**
   * A command's provider id, or an internal id for a provider that
   * a command's provider delegates to (e.g. "dictionary" for "translate").
   */
  id: string
  /** Parse the selection. Returns null when the selection is not applicable. */
  match(selectionText: string, ctx: HoverCardContext): I | null
  /** Backends tried in order until one succeeds. */
  backends: HoverCardBackend<I, O>[]
  /** Key of the result in the page's cache; null not to cache it. */
  cacheKey(input: I, ctx: HoverCardContext): string | null
  /**
   * Whether a result may be cached, when its input has a key; e.g. not one
   * that asks to change a setting, which the user may have done since.
   * All are cached by default.
   */
  isCacheable?(output: O): boolean
  render(output: O, meta: HoverCardResultMeta): React.ReactNode
  messages?: HoverCardMessages
}

export type HoverCardAttempt = {
  backendId: string
  outcome: "skipped" | "failed" | "succeeded"
  error?: HoverCardErrorKind
}
