import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { PictureInPicture2, PictureInPicture } from "lucide-react"
import { useSection } from "@/hooks/useSettings"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { isHoverCardCommand } from "@/lib/commandGuards"
import type { HoverCardOption } from "@/types"
import { t } from "@/services/i18n"
import { themeContext, useTheme } from "@/hooks/useTheme"
import { useHoverCardLoader } from "@/hooks/useHoverCard"
import {
  HoverCardWindowStore,
  HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS,
  type HoverCardWindowState,
} from "@/services/hoverCard/window"
import { HoverCardBody } from "./HoverCardPanel"
import { WordLookupHint } from "./WordLookupHint"
import { HoverCardScroll } from "./HoverCardScroll"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import { resolveTargetLanguage, suggestsWordLookup } from "@/services/hoverCard"
import { messageClass } from "./styles"
import { usePictureInPicture } from "./usePictureInPicture"

/**
 * The command's current option, so that a change in the settings (e.g.
 * turning on the dictionary) applies while the window is open. Falls back
 * to the option the window was opened with, e.g. until the commands load
 * or when the command was deleted.
 */
function useLiveHoverCardOption(
  input: HoverCardWindowState | null,
): HoverCardOption | null {
  const { data: commands } = useSection(CACHE_SECTIONS.COMMANDS)
  const commandId = input?.commandId
  const live = useMemo(() => {
    const command = commands?.find((c) => c.id === commandId)
    return command && isHoverCardCommand(command)
      ? command.hoverCardOption
      : null
  }, [commands, commandId])
  return live ?? input?.option ?? null
}

/**
 * Page of the hover card window opened by "Keep".
 * Shows the latest selection and its result, and runs the provider again
 * when the selection on a web page changes.
 */
export function HoverCardWindow() {
  const theme = useTheme(document.documentElement)
  const [input, setInput] = useState<HoverCardWindowState | null>(null)
  const pip = usePictureInPicture(input?.title)
  // The PiP document follows the theme setting as this page does.
  useTheme(pip.pipWindow?.document.documentElement)
  const option = useLiveHoverCardOption(input)
  const { state, load } = useHoverCardLoader(option)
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
  const hasOption = option != null

  useEffect(() => {
    if (!hasOption || !text) return
    // The first input is shown at once; later ones wait for the selection
    // to settle.
    const delay = loadedOnce.current ? HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS : 0
    loadedOnce.current = true
    const timer = window.setTimeout(() => load(text, pageLang), delay)
    return () => window.clearTimeout(timer)
  }, [hasOption, text, pageLang, load])

  const wordLookupHint =
    option != null &&
    input?.commandId != null &&
    state.status === "success" &&
    suggestsWordLookup(option, text, {
      targetLanguage: resolveTargetLanguage(option),
      pageLang,
    })

  // A click in this window is a user activation, which allows a model download.
  const activate = () => {
    reportHoverCardAction("activate")
    load(text, pageLang)
  }

  const enterPictureInPicture = () => {
    reportHoverCardAction("picture_in_picture")
    pip
      .enter()
      .catch((e) =>
        console.error("Failed to open the picture-in-picture window", e),
      )
  }

  const pipButton = pip.pipWindow ? (
    <button type="button" className={toolbarButtonClass} onClick={pip.exit}>
      <PictureInPicture className="size-3.5" aria-hidden />
      {t("HoverCard_pictureInPictureExit")}
    </button>
  ) : pip.supported ? (
    <button
      type="button"
      className={toolbarButtonClass}
      onClick={enterPictureInPicture}
    >
      <PictureInPicture2 className="size-3.5" aria-hidden />
      {t("HoverCard_pictureInPicture")}
    </button>
  ) : null

  const content = (
    <>
      {/*
       * Only the result scrolls, so the page never has a second scrollbar
       * and the source text stays visible. The paddings match the card's,
       * so that the content stays where the card was.
       */}
      <main className="bg-background text-foreground flex h-screen flex-col gap-2.5 py-3 pr-1.5 pl-4 text-sm leading-normal">
        {text && (
          <section className="shrink-0 border-b pb-2.5">
            {/*
             * The button's px-1.5 plus pr-1 equals the scroll area's
             * padding, as on the card.
             */}
            <div className="mb-1 flex items-center justify-between gap-2 pr-1">
              <h2 className="text-foreground/70 text-xs font-semibold">
                {t("HoverCard_selectedText")}
              </h2>
              {pipButton}
            </div>
            <HoverCardScroll viewportClassName="max-h-30">
              <p className="text-foreground whitespace-pre-wrap wrap-anywhere">
                {text}
              </p>
            </HoverCardScroll>
          </section>
        )}
        <HoverCardScroll className="min-h-0 flex-1">
          {state.status === "empty" ? (
            <p className={messageClass}>{t("HoverCard_empty")}</p>
          ) : (
            <HoverCardBody state={state} onActivate={activate} />
          )}
          {wordLookupHint && (
            <div className="mt-3">
              <WordLookupHint commandId={input.commandId} />
            </div>
          )}
        </HoverCardScroll>
      </main>
    </>
  )

  return (
    <themeContext.Provider value={theme}>
      {pip.pipWindow ? (
        <>
          {createPortal(content, pip.pipWindow.document.body)}
          {/* Shown when the user restores this minimized window. */}
          <main className="bg-background text-foreground flex h-screen flex-col items-center justify-center gap-3 p-4 text-sm">
            <p className={messageClass}>
              {t("HoverCard_pictureInPictureActive")}
            </p>
            <button
              type="button"
              className={toolbarButtonClass}
              onClick={pip.exit}
            >
              <PictureInPicture className="size-3.5" aria-hidden />
              {t("HoverCard_pictureInPictureExit")}
            </button>
          </main>
        </>
      ) : (
        content
      )}
    </themeContext.Provider>
  )
}

const toolbarButtonClass =
  "text-foreground/70 hover:bg-hover hover:text-foreground inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium"
