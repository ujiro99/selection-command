import { useCallback, useEffect, useRef, useState } from "react"
import {
  loadHoverCard,
  resolveTargetLanguage,
  HoverCardError,
  type HoverCardErrorKind,
} from "@/services/hoverCard"
import { resolveTargetCurrency } from "@/services/currency/currencies"
import type { HoverCardOption } from "@/types"
import type { HoverCardSelection } from "@/services/hoverCard/selection"

// Only for the hover card window: the content script does not load the
// providers, which the menu item never runs.

export type HoverCardState =
  | { status: "idle" }
  | { status: "loading"; progress?: number }
  | { status: "success"; content: React.ReactNode }
  | { status: "empty" }
  | {
      status: "error"
      kind: HoverCardErrorKind
      /**
       * The languages, when known: e.g. the pair whose language pack
       * a click downloads, or the source language that is not supported.
       */
      sourceLanguage?: string
      targetLanguage?: string
    }

/**
 * Runs a hover card provider and tracks its state.
 * Starting a new load cancels the previous one.
 */
export function useHoverCardLoader(option: HoverCardOption | null) {
  const [state, setState] = useState<HoverCardState>({ status: "idle" })
  const controller = useRef<AbortController>()

  useEffect(() => () => controller.current?.abort(), [])

  // Depend on the values, as the option object is recreated on every read.
  const provider = option?.provider
  const targetLanguage = option?.targetLanguage
  const wordLookup = option?.wordLookup
  const targetCurrency = option?.targetCurrency

  const load = useCallback(
    async ({ text, ...page }: HoverCardSelection) => {
      if (!provider) return
      const opt: HoverCardOption = {
        provider,
        targetLanguage,
        wordLookup,
        targetCurrency,
      }
      controller.current?.abort()
      const ac = new AbortController()
      controller.current = ac

      setState({ status: "loading" })
      try {
        const content = await loadHoverCard(opt, text, {
          signal: ac.signal,
          ctx: {
            ...page,
            targetLanguage: resolveTargetLanguage(opt),
            targetCurrency: resolveTargetCurrency(opt.targetCurrency),
            onProgress: (progress) => {
              if (!ac.signal.aborted) setState({ status: "loading", progress })
            },
          },
        })
        if (ac.signal.aborted) return
        setState(
          content == null
            ? { status: "empty" }
            : { status: "success", content },
        )
      } catch (e) {
        if (ac.signal.aborted) return
        if (!(e instanceof HoverCardError)) {
          setState({ status: "error", kind: "failed" })
          return
        }
        const { kind, sourceLanguage, targetLanguage } = e
        setState({ status: "error", kind, sourceLanguage, targetLanguage })
      }
    },
    [provider, targetLanguage, wordLookup, targetCurrency],
  )

  return { state, load }
}
