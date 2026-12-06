import { useEffect, useRef, useState } from "react"
import { t } from "@/services/i18n"
import { themeContext, useTheme } from "@/hooks/useTheme"
import { useHoverCardLoader, needsLoad } from "@/hooks/useHoverCard"
import {
  HoverCardWindowStore,
  HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS,
  type HoverCardWindowState,
} from "@/services/hoverCard/window"
import { HoverCardBody } from "./HoverCardPanel"
import { WordLookupHint } from "./WordLookupHint"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import {
  resolveTargetLanguage,
  suggestsWordLookup,
} from "@/services/hoverCard"
import { messageClass } from "./styles"

/**
 * Page of the hover card window opened by "Keep".
 * Shows the latest selection and its result, and runs the provider again
 * when the selection on a web page changes.
 */
export function HoverCardWindow() {
  const theme = useTheme(document.documentElement)
  const [input, setInput] = useState<HoverCardWindowState | null>(null)
  const { state, load } = useHoverCardLoader(input?.option ?? null)
  const loadedOnce = useRef(false)

  useEffect(() => {
    HoverCardWindowStore.get().then(setInput)
    return HoverCardWindowStore.subscribe((s) => {
      // Keep showing the last result while the state is being cleared.
      if (s != null) setInput(s)
    })
  }, [])

  useEffect(() => {
    if (input?.title) document.title = input.title
  }, [input?.title])

  const text = input?.text ?? ""
  const pageLang = input?.pageLang
  const hasOption = input?.option != null

  useEffect(() => {
    if (!hasOption || !text) return
    // The first input is shown at once; later ones wait for the selection
    // to settle.
    const delay = loadedOnce.current ? HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS : 0
    loadedOnce.current = true
    const timer = window.setTimeout(() => load(text, pageLang), delay)
    return () => window.clearTimeout(timer)
  }, [hasOption, text, pageLang, load])

  const option = input?.option
  const wordLookupHint =
    option != null &&
    input?.commandId != null &&
    state.status === "success" &&
    suggestsWordLookup(option, text, {
      targetLanguage: resolveTargetLanguage(option),
      pageLang,
    })

  // A click in this window is a user activation, which allows a model download.
  const retry = needsLoad(state)
    ? () => {
        if (state.status === "error") reportHoverCardAction("activate")
        load(text, pageLang)
      }
    : undefined

  return (
    <themeContext.Provider value={theme}>
      {/*
       * Only the result scrolls, so the page never has a second scrollbar
       * and the source text stays visible.
       */}
      <main className="bg-background text-foreground flex h-screen flex-col gap-2.5 px-3.5 py-3 text-sm leading-normal">
        {text && (
          <section className="shrink-0 border-b pb-2.5">
            <h2 className="text-foreground/70 mb-1 text-xs font-semibold">
              {t("HoverCard_selectedText")}
            </h2>
            <p className="text-foreground max-h-30 overflow-y-auto whitespace-pre-wrap wrap-anywhere">
              {text}
            </p>
          </section>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {retry ? (
            <button type="button" className="text-left" onClick={retry}>
              <HoverCardBody state={state} />
            </button>
          ) : state.status === "empty" ? (
            <p className={messageClass}>{t("HoverCard_empty")}</p>
          ) : (
            <HoverCardBody state={state} />
          )}
          {wordLookupHint && (
            <div className="mt-3">
              <WordLookupHint commandId={input.commandId} />
            </div>
          )}
        </div>
      </main>
    </themeContext.Provider>
  )
}
