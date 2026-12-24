import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { PictureInPicture2 } from "lucide-react"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  HoverWindowStore,
  type HoverWindowState,
  type HoverWindowResizeProps,
  type PromoteHoverWindowProps,
} from "@/services/hoverCard/hoverWindow"
import { useSection, useUserSettings } from "@/hooks/useSettings"
import { toCssVariables } from "@/services/option/userStyles"
import { cn, isMac } from "@/lib/utils"
import css from "./HoverCardWindow.module.css"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { isHoverCardCommand } from "@/lib/commandGuards"
import type { HoverCardOption } from "@/types"
import { t } from "@/services/i18n"
import { themeContext, useTheme } from "@/hooks/useTheme"
import { useHoverCardLoader } from "@/hooks/useHoverCardLoader"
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
import {
  hoverCardMessages,
  resolveTargetLanguage,
  suggestsWordLookup,
} from "@/services/hoverCard"
import { messageClass } from "./styles"
import { usePictureInPicture } from "./usePictureInPicture"
import { reportHoverWindowPointer } from "@/services/hoverCard/openWindow"
import {
  selectionKey,
  type HoverCardSelection,
} from "@/services/hoverCard/selection"

/**
 * The command's current settings, so that a change (e.g. turning on the
 * dictionary) applies while the window is open:
 * - option: falls back to the option the window was opened with, e.g. until
 *   the commands load or when the command was deleted.
 * - pipSize: the size of the content in Picture-in-Picture.
 */
function useLiveCommand(input: HoverCardWindowInput | null): {
  option: HoverCardOption | null
  pipSize: { width: number; height: number } | undefined
} {
  const { data: commands } = useSection(CACHE_SECTIONS.COMMANDS)
  const commandId = input?.commandId
  const command = useMemo(() => {
    const c = commands?.find((c) => c.id === commandId)
    return c && isHoverCardCommand(c) ? c : null
  }, [commands, commandId])
  const width = command?.pictureInPictureOption?.width
  const height = command?.pictureInPictureOption?.height
  const pipSize = useMemo(
    () => (width && height ? { width, height } : undefined),
    [width, height],
  )
  return {
    option: command?.hoverCardOption ?? input?.option ?? null,
    pipSize,
  }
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
 * On macOS, the page gets no mouse events while this window has the focus,
 * so this page tells the leave, except onto the title bar; a move or resize
 * postpones the hide.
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
    const tellsLeave = isMac()
    const onLeave = (e: MouseEvent) => {
      told = false
      // Out through the top edge is onto the title bar, e.g. to move the
      // window: the menu item is not there.
      if (!tellsLeave || e.clientY <= 0) return
      reportHoverWindowPointer("window", false).catch(() => {})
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
  const { option, pipSize } = useLiveCommand(input)
  const pip = usePictureInPicture(input?.title, pipSize, (size) => {
    if (input?.commandId == null) return
    Ipc.send<SavePictureInPictureSizeProps>(
      ServiceWorkerCommand.savePictureInPictureSize,
      { commandId: input.commandId, ...size },
    ).catch(console.error)
  })
  // The PiP document follows the theme setting as this page does.
  useTheme(pip.pipWindow?.document.documentElement)
  const { state, load } = useHoverCardLoader(option)
  const loadedOnce = useRef(false)

  useHoverWindowPointer(mode === "hover")

  // Chrome only reports committed bounds to the worker. Send the outer
  // dimensions during the drag too, including the frame used by windows.create.
  const commandId = input?.commandId
  useEffect(() => {
    if (mode !== "hover" || windowId == null || !commandId) return
    const onResize = () => {
      const { outerWidth: width, outerHeight: height } = window
      if (document.hidden || width <= 0 || height <= 0) return
      Ipc.send<HoverWindowResizeProps>(ServiceWorkerCommand.hoverWindowResize, {
        windowId,
        commandId,
        width,
        height,
      }).catch(console.error)
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [mode, windowId, commandId])

  // Esc closes the hover window, e.g. after a click in it gave it the focus.
  // The kept window is a window of its own, closed as any other.
  useEffect(() => {
    if (mode !== "hover" || windowId == null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return
      chrome.windows.remove(windowId).catch(console.error)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [mode, windowId])

  useEffect(() => {
    if (input?.title) document.title = input.title
  }, [input?.title])

  // Depend on the value, as the object is recreated on every read.
  const key = input && selectionKey(input.selection)
  const selection = useMemo(
    () => (key == null ? null : (JSON.parse(key) as HoverCardSelection)),
    [key],
  )
  const hasOption = option != null

  useEffect(() => {
    if (!hasOption || !selection?.text) return
    // The first input is shown at once; later ones wait for the selection
    // to settle.
    const delay = loadedOnce.current ? HOVER_CARD_WINDOW_INPUT_DEBOUNCE_MS : 0
    loadedOnce.current = true
    const timer = window.setTimeout(() => load(selection), delay)
    return () => window.clearTimeout(timer)
  }, [hasOption, selection, load])

  const wordLookupHint =
    option != null &&
    selection != null &&
    state.status === "success" &&
    suggestsWordLookup(option, selection.text, {
      targetLanguage: resolveTargetLanguage(option),
      pageLang: selection.pageLang,
    })

  // A click in this window is a user activation, which allows a model download.
  const activate = () => {
    if (selection != null) load(selection)
  }

  /**
   * "Keep on top", shown only where Picture-in-Picture is supported. The
   * click is a user activation of this page, so it can open the PiP window
   * at once. The hover window is first moved to the kept state.
   */
  const keepOnTop = async () => {
    const fromHover = mode === "hover"
    if (fromHover) {
      if (windowId == null) return
      const kept = await Ipc.send<PromoteHoverWindowProps, boolean>(
        ServiceWorkerCommand.promoteHoverWindow,
        { windowId },
      )
      if (!kept) return
    }
    try {
      await pip.enter()
      reportHoverCardAction("picture_in_picture")
    } catch (e) {
      console.error("Failed to open the picture-in-picture window", e)
      // The hover window stays as the normal kept window, in front.
      if (fromHover && windowId != null) {
        await chrome.windows.update(windowId, { focused: true })
      }
    }
  }

  const content = (
    <>
      {/*
       * Only the result, without the selected text, to save the space. Only
       * the result scrolls, so the page never has a second scrollbar.
       */}
      <main
        className={cn(
          css.window,
          "bg-background text-foreground flex h-screen flex-col gap-2.5 py-3 pr-1.5 pl-4 text-sm leading-normal",
        )}
        style={windowStyle}
      >
        <HoverCardScroll className="min-h-0 flex-1">
          {/*
           * No text is never loaded, e.g. when opened from a shortcut without
           * a selection: say so instead of loading forever.
           */}
          {state.status === "empty" ||
          (selection != null && !selection.text) ? (
            <p className={messageClass}>
              {t(
                hoverCardMessages(option?.provider).empty ?? "HoverCard_empty",
              )}
            </p>
          ) : (
            <HoverCardBody
              state={state}
              onActivate={activate}
              provider={option?.provider}
            />
          )}
          {wordLookupHint && commandId && (
            <div className="mt-3">
              <WordLookupHint commandId={commandId} />
            </div>
          )}
        </HoverCardScroll>
        {/* Not in Picture-in-Picture, where the result takes the space. */}
        {pip.supported && !pip.pipWindow && (
          <div className={toolbarClass}>
            <button
              type="button"
              className={toolbarButtonClass}
              onClick={() => {
                keepOnTop().catch((e) =>
                  console.error("Failed to keep the window on top", e),
                )
              }}
            >
              <PictureInPicture2 className="size-3.5" aria-hidden />
              {t("HoverCard_pictureInPicture")}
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

const toolbarClass = "flex shrink-0 items-center justify-end gap-2 pr-1"

const toolbarButtonClass =
  "text-foreground/70 hover:bg-hover hover:text-foreground inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium"
