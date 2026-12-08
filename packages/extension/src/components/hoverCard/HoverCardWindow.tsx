import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { PictureInPicture2, PictureInPicture, Pin } from "lucide-react"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  HoverWindowStore,
  isHoverWindowPage,
  type PromoteHoverWindowProps,
} from "@/services/hoverCard/hoverWindow"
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
  type HoverCardWindowInput,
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
  input: WindowInput | null,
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

type WindowInput = HoverCardWindowInput & {
  /** EXPERIMENT: when the hover window was requested (hover mode only). */
  requestedAt?: number
}

/**
 * - keep: opened by "Keep"; follows the selection.
 * - hover: EXPERIMENT, opened on hover instead of the card. "Keep" turns it
 *   into the kept window.
 */
type WindowMode = "keep" | "hover"

/**
 * EXPERIMENT: tells the service worker when the pointer enters or leaves
 * the hover window, so that it is not hidden while the pointer is on it.
 */
function useHoverWindowPointer(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    // Report only changes; mousemove fires often.
    let reported: boolean | null = null
    const send = (inside: boolean) => () => {
      if (reported === inside) return
      reported = inside
      Ipc.send(ServiceWorkerCommand.hoverWindowPointer, { inside }).catch(
        () => {},
      )
    }
    const onEnter = send(true)
    const onLeave = send(false)
    root.addEventListener("mouseenter", onEnter)
    // mouseenter may not fire, e.g. when the window opened under the
    // pointer or the window was inactive; any move inside tells it too.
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
 * EXPERIMENT: time from the hover request to the display of its input, to
 * compare the window with the card.
 */
function useDisplayLatency(requestedAt: number | undefined) {
  const [latency, setLatency] = useState<number | null>(null)
  useEffect(() => {
    if (requestedAt == null) return
    const frame = window.requestAnimationFrame(() => {
      const ms = Date.now() - requestedAt
      setLatency(ms)
      console.debug(`[HoverCard] hover window shown in ${ms}ms`)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [requestedAt])
  return latency
}

/**
 * Page of the hover card window opened by "Keep".
 * Shows the latest selection and its result, and runs the provider again
 * when the selection on a web page changes.
 */
export function HoverCardWindow() {
  const theme = useTheme(document.documentElement)
  const [mode, setMode] = useState<WindowMode>(() =>
    isHoverWindowPage() ? "hover" : "keep",
  )
  const [input, setInput] = useState<WindowInput | null>(null)
  const pip = usePictureInPicture(input?.title)
  // The PiP document follows the theme setting as this page does.
  useTheme(pip.pipWindow?.document.documentElement)
  const option = useLiveHoverCardOption(input)
  const { state, load } = useHoverCardLoader(option)
  const loadedOnce = useRef(false)

  useEffect(() => {
    const store: {
      get: () => Promise<WindowInput | null>
      subscribe: (cb: (s: WindowInput | null) => void) => () => void
    } = mode === "hover" ? HoverWindowStore : HoverCardWindowStore
    store.get().then((s) => {
      if (s != null || mode === "keep") setInput(s)
    })
    return store.subscribe((s) => {
      // Keep showing the last result while the state is being cleared.
      if (s != null) setInput(s)
    })
  }, [mode])

  useHoverWindowPointer(mode === "hover")
  const latency = useDisplayLatency(
    mode === "hover" ? input?.requestedAt : undefined,
  )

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

  /**
   * EXPERIMENT: "Keep" in the hover window. The click is a user activation
   * of this page, so it can open the PiP window at once.
   */
  const keepHoverWindow = async () => {
    reportHoverCardAction("keep")
    const current = await chrome.windows.getCurrent()
    if (current.id == null) return
    const kept = await Ipc.send<PromoteHoverWindowProps, boolean>(
      ServiceWorkerCommand.promoteHoverWindow,
      { windowId: current.id },
    )
    if (!kept) return
    setMode("keep")
    try {
      if (!pip.supported) throw new Error("not supported")
      await pip.enter()
      reportHoverCardAction("picture_in_picture")
    } catch (e) {
      // Stay as the normal kept window.
      console.error("Failed to open the picture-in-picture window", e)
      await chrome.windows.update(current.id, { focused: true })
    }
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
        {text && mode === "keep" && (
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
          <div className="flex shrink-0 items-center justify-between gap-2 pr-1">
            <span className="text-muted-foreground text-xs">
              {latency != null && `shown in ${latency}ms`}
            </span>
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
