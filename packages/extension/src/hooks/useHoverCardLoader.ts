import { useCallback, useEffect, useRef, useState } from "react"
import {
  loadHoverCard,
  resolveTargetLanguage,
  HoverCardError,
  type HoverCardErrorKind,
} from "@/services/hoverCard"
import type { HoverCardOption } from "@/types"
import {
  selectionKey,
  type HoverCardSelection,
} from "@/services/hoverCard/selection"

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

const IDLE: HoverCardState = { status: "idle" }

/** Identifies what a result is for. */
const inputKey = (optionKey: string, selection: HoverCardSelection) =>
  optionKey + selectionKey(selection)

/**
 * Runs a hover card provider and tracks its state.
 * Starting a new load cancels the previous one.
 * The state is that of the given option and selection: it is idle once they
 * change, until they are loaded, so that the result of the previous command
 * is never shown for the new one.
 */
export function useHoverCardLoader(
  option: HoverCardOption | null,
  selection: HoverCardSelection | null,
) {
  const [loaded, setLoaded] = useState<{ key: string; state: HoverCardState }>()
  const controller = useRef<AbortController>()

  useEffect(() => () => controller.current?.abort(), [])

  // Depend on the value, as the option object is recreated on every read.
  const optionKey = option && JSON.stringify(option)

  const load = useCallback(
    async (selection: HoverCardSelection) => {
      if (optionKey == null) return
      const { text, ...page } = selection
      const key = inputKey(optionKey, selection)
      const setState = (state: HoverCardState) => setLoaded({ key, state })
      const opt = JSON.parse(optionKey) as HoverCardOption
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
            targetCurrency: opt.targetCurrency,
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
    [optionKey],
  )

  const isCurrent =
    optionKey != null &&
    selection != null &&
    loaded?.key === inputKey(optionKey, selection)
  return { state: isCurrent ? loaded.state : IDLE, load }
}
