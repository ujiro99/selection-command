import { useCallback, useEffect, useRef, useState } from "react"
import {
  loadHoverCard,
  resolveTargetLanguage,
  HoverCardError,
  type HoverCardErrorKind,
} from "@/services/hoverCard"
import type { HoverCardOption } from "@/types"
import type { HoverCardSelection } from "@/services/hoverCard/selection"

// For the hover card window, and for the result popup in incognito, where
// that window cannot open.

export type HoverCardState =
  | { status: "idle" }
  | {
      status: "loading"
      progress?: number
      /** The content so far, shown while the rest is loading. */
      content?: React.ReactNode
    }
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

/**
 * Runs a hover card provider and tracks its state.
 * Starting a new load cancels the previous one.
 * The state is that of the given option and selection: it is idle once they
 * change, until they are loaded, so that the result of the previous command
 * is never shown for the new one.
 * @param selection - Compared by identity: keep the object while its value
 *   stays the same.
 */
export function useHoverCardLoader(
  option: HoverCardOption | null,
  selection: HoverCardSelection | null,
) {
  const [loaded, setLoaded] = useState<{
    optionKey: string
    selection: HoverCardSelection
    state: HoverCardState
  }>()
  const controller = useRef<AbortController>()

  useEffect(() => () => controller.current?.abort(), [])

  // Depend on the value, as the option object is recreated on every read.
  const optionKey = option && JSON.stringify(option)

  const load = useCallback(async () => {
    if (optionKey == null || selection == null) return
    const { text, ...page } = selection
    const setState = (state: HoverCardState) =>
      setLoaded({ optionKey, selection, state })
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
            if (ac.signal.aborted) return
            // The content shown so far stays, e.g. while the model of another
            // candidate language is downloaded.
            setLoaded((prev) => ({
              optionKey,
              selection,
              state: {
                status: "loading",
                progress,
                content:
                  prev?.selection === selection &&
                  prev.optionKey === optionKey &&
                  prev.state.status === "loading"
                    ? prev.state.content
                    : undefined,
              },
            }))
          },
        },
        onPartial: (content) => {
          if (!ac.signal.aborted) setState({ status: "loading", content })
        },
      })
      if (ac.signal.aborted) return
      setState(
        content == null ? { status: "empty" } : { status: "success", content },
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
  }, [optionKey, selection])

  const isCurrent =
    loaded?.optionKey === optionKey && loaded.selection === selection
  return { state: isCurrent ? loaded.state : IDLE, load }
}
