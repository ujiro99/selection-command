import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { PictureInPicture2, Pin } from "lucide-react"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  HoverWindowStore,
  type HoverWindowState,
  type PromoteHoverWindowProps,
} from "@/services/hoverCard/hoverWindow"
import { useSection, useUserSettings } from "@/hooks/useSettings"
import { toCssVariables } from "@/services/option/userStyles"
import { cn } from "@/lib/utils"
import css from "./HoverCardWindow.module.css"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { isHoverCardCommand } from "@/lib/commandGuards"
import type { HoverCardOption } from "@/types"
import { t } from "@/services/i18n"
import { themeContext, useTheme } from "@/hooks/useTheme"
import { useHoverCardLoader } from "@/hooks/useHoverCard"
import {
  HoverCardWindowStore,
  HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS,
  type HoverCardWindowInput,
  type HoverCardWindowState,
  type SavePictureInPictureSizeProps,
} from "@/services/hoverCard/window"
import { HoverCardBody } from "./HoverCardBody"
import { WordLookupHint } from "./WordLookupHint"
import { HoverCardScroll } from "./HoverCardScroll"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import { resolveTargetLanguage, suggestsWordLookup } from "@/services/hoverCard"
import { messageClass } from "./styles"
import { usePictureInPicture } from "./usePictureInPicture"
import { reportHoverWindowPointer } from "@/services/hoverCard/openWindow"

/**
 * The command's current option, so that a change in the settings (e.g.
 * turning on the dictionary) applies while the window is open. Falls back
 * to the option the window was opened with, e.g. until the commands load
 * or when the command was deleted.
 */
function useLiveHoverCardOption(
  input: HoverCardWindowInput | null,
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

/** The size of the content in Picture-in-Picture saved in the command. */
function usePictureInPictureSize(commandId: string | undefined) {
  const { data: commands } = useSection(CACHE_SECTIONS.COMMANDS)
  const command = commands?.find((c) => c.id === commandId)
  const size =
    command && isHoverCardCommand(command)
      ? command.pictureInPictureOption
      : undefined
  const width = size?.width
  const height = size?.height
  return useMemo(
    () => (width && height ? { width, height } : undefined),
    [width, height],
  )
}

/**
 * - keep: opened by "Keep"; follows the selection.
 * - hover: opened on hover over the menu item. "Keep" turns it into the
 *   kept window.
 */
type WindowMode = "keep" | "hover"

/**
 * Which window this page is, and its input: the state that names this
 * window's id tells it. "Keep" moves the window from the hover state to the
 * kept state, which switches the mode.
 * The last mode and input stay while the state is cleared, e.g. while the
 * window closes.
 */
function useWindowInput() {
  const [windowId, setWindowId] = useState<number | null>(null)
  const [hover, setHover] = useState<HoverWindowState | null>(null)
  const [kept, setKept] = useState<HoverCardWindowState | null>(null)

  useEffect(() => {
    chrome.windows
      .getCurrent()
      .then((w) => setWindowId(w.id ?? null))
      .catch(console.error)
    HoverWindowStore.get().then(setHover).catch(console.error)
    HoverCardWindowStore.get().then(setKept).catch(console.error)
    const unsubscribes = [
      HoverWindowStore.subscribe(setHover),
      HoverCardWindowStore.subscribe(setKept),
    ]
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
  }, [])

  const [shown, setShown] = useState<{
    mode: WindowMode
    input: HoverCardWindowInput
  } | null>(null)
  useEffect(() => {
    if (windowId == null) return
    if (kept?.windowId === windowId) setShown({ mode: "keep", input: kept })
    else if (hover?.windowId === windowId)
      setShown({ mode: "hover", input: hover })
  }, [windowId, hover, kept])

  return { windowId, mode: shown?.mode, input: shown?.input ?? null }
}

/**
 * Tells the service worker when the pointer enters the hover window, so
 * that it is not hidden while the pointer is on it. Leaving it is told by
 * the page the menu is on, once the pointer moves there: off this page,
 * e.g. on the window's frame while resizing it, it still counts as here.
 */
function useHoverWindowPointer(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    // Tell it once per visit; mousemove fires often.
    let told = false
    const onEnter = () => {
      if (told) return
      told = true
      reportHoverWindowPointer("window", true).catch(() => {})
    }
    const onLeave = () => {
      told = false
    }
    root.addEventListener("mouseenter", onEnter)
    // mouseenter may not fire, e.g. when the window opened under the
    // pointer; any move inside tells it too.
    document.addEventListener("mousemove", onEnter, { passive: true })
    root.addEventListener("mouseleave", onLeave)
    return () => {
      root.removeEventListener("mouseenter", onEnter)
      document.removeEventListener("mousemove", onEnter)
      root.removeEventListener("mouseleave", onLeave)
    }
  }, [enabled])
}

/**
 * Page of the hover card window.
 * - hover mode: shows the result for the hovered menu item.
 * - keep mode: shows the latest selection and its result, and runs the
 *   provider again when the selection on a web page changes.
 */
export function HoverCardWindow() {
  const theme = useTheme(document.documentElement)
  // The colors set in the user styles, as on the popup menu.
  const { userSettings } = useUserSettings()
  const windowStyle = useMemo(
    () => toCssVariables(userSettings?.userStyles),
    [userSettings?.userStyles],
  )
  const { windowId, mode, input } = useWindowInput()
  const pipSize = usePictureInPictureSize(input?.commandId)
  const pip = usePictureInPicture(input?.title, pipSize, (size) => {
    if (input?.commandId == null) return
    Ipc.send<SavePictureInPictureSizeProps>(
      ServiceWorkerCommand.savePictureInPictureSize,
      { commandId: input.commandId, ...size },
    ).catch(console.error)
  })
  // The PiP document follows the theme setting as this page does.
  useTheme(pip.pipWindow?.document.documentElement)
  const option = useLiveHoverCardOption(input)
  const { state, load } = useHoverCardLoader(option)
  const loadedOnce = useRef(false)

  useHoverWindowPointer(mode === "hover")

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
  const activate = () => load(text, pageLang)

  const enterPictureInPicture = () => {
    pip
      .enter()
      .then(() => reportHoverCardAction("picture_in_picture"))
      .catch((e) =>
        console.error("Failed to open the picture-in-picture window", e),
      )
  }

  /**
   * "Keep" in the hover window. The click is a user activation
   * of this page, so it can open the PiP window at once.
   */
  const keepHoverWindow = async () => {
    if (windowId == null) return
    // The service worker moves this window to the kept state.
    const kept = await Ipc.send<PromoteHoverWindowProps, boolean>(
      ServiceWorkerCommand.promoteHoverWindow,
      { windowId },
    )
    if (!kept) return
    if (pip.supported) {
      try {
        await pip.enter()
        reportHoverCardAction("picture_in_picture")
        return
      } catch (e) {
        console.error("Failed to open the picture-in-picture window", e)
      }
    }
    // Stay as the normal kept window.
    await chrome.windows.update(windowId, { focused: true })
  }

  const pipButton = pip.supported ? (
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
      <main
        className={cn(
          css.window,
          "bg-background text-foreground flex h-screen flex-col gap-2.5 py-3 pr-1.5 pl-4 text-sm leading-normal",
        )}
        style={windowStyle}
      >
        {/* Not in Picture-in-Picture, where the result takes the space. */}
        {text && mode === "keep" && !pip.pipWindow && (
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
        {mode === "hover" && (
          <div className="flex shrink-0 items-center justify-end gap-2 pr-1">
            <button
              type="button"
              className={toolbarButtonClass}
              onClick={() => {
                keepHoverWindow().catch((e) =>
                  console.error("Failed to keep the hover window", e),
                )
              }}
            >
              <Pin className="size-3.5 rotate-45" aria-hidden />
              {t("HoverCard_keep")}
            </button>
          </div>
        )}
      </main>
    </>
  )

  return (
    <themeContext.Provider value={theme}>
      {pip.pipWindow ? (
        <>
          {createPortal(content, pip.pipWindow.document.body)}
          {/* Shown when the user restores this minimized window. */}
          <main
            className={cn(
              css.window,
              "bg-background text-foreground flex h-screen flex-col items-center justify-center gap-3 p-4 text-sm",
            )}
            style={windowStyle}
          >
            <p className={messageClass}>
              {t("HoverCard_pictureInPictureActive")}
            </p>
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
