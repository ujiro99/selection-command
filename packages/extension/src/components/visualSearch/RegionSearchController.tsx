import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ALIGN, OPEN_MODE, PAGE_ACTION_OPEN_MODE, SIDE } from "@/const"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { Menu } from "@/components/menu/Menu"
import { useSettingsWithImageCache } from "@/hooks/useSettingsWithImageCache"
import { useThemeContext } from "@/hooks/useTheme"
import { usesIconColor } from "@/services/option/userStyles"
import { popupContext, type ContextType } from "@/hooks/usePopupContext"
import {
  commandSupportsInput,
  commandUsesRegionCapture,
  isPageActionCommand,
  isVisualSearchCommand,
} from "@/lib/commandGuards"
import { VISUAL_SEARCH_LOCAL_START_EVENT } from "@/action/visualSearch"
import { Ipc, ServiceWorkerCommand, TabCommand } from "@/services/ipc"
import {
  cancelActiveRegionSelection,
  startRegionSelection,
} from "@/services/visualSearch/regionOverlay"
import type {
  CaptureRegionParam,
  CaptureRegionResult,
  CaptureSnapshotResult,
  ExecuteVisualSearchFromSnapshotParam,
} from "@/services/visualSearch/serviceWorker"
import type { ViewportMetrics, ViewportRect } from "@/services/visualSearch/geometry"
import type { PageActionCommand, VisualSearchCommand } from "@/types"
import css from "@/components/Popup.module.css"

type RegionCaptureCommand = VisualSearchCommand | PageActionCommand

type ActiveRegionPopup = {
  captureId: string
  region: ViewportRect
}

type PendingGestureConfirm = {
  command: RegionCaptureCommand
  snapshotId: string
  region: ViewportRect
  viewport: ViewportMetrics
  invocation?: RegionInvocationContext
}

type RegionInvocationContext = {
  selectionText?: string
  selectionFromClipboard?: boolean
  pageUrl?: string
  pageHtml?: string
  selectionHtml?: string
}

const waitTwoFrames = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame !== "function") {
      resolve()
      return
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })

/**
 * Listens for TabCommand.startRegionSelection, runs the region drag overlay,
 * captures the region via the service worker, and displays the existing Menu
 * component filtered to region-compatible commands.
 */
export function RegionSearchController(): JSX.Element | null {
  const { commands, userSettings } = useSettingsWithImageCache()
  const isDarkTheme = useThemeContext() === "dark"
  const [active, setActive] = useState<ActiveRegionPopup | null>(null)
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingGestureConfirm | null>(null)
  const commandsRef = useRef(commands)
  commandsRef.current = commands

  // Use state (not a mutable ref) so PopoverAnchor receives a real DOM node
  // before PopoverContent mounts and positions itself.
  const [anchorElm, setAnchorElm] = useState<HTMLDivElement | null>(null)

  const closeAndDiscard = useCallback((shouldDiscard: boolean) => {
    setActive((prev) => {
      if (prev && shouldDiscard) {
        Ipc.send(ServiceWorkerCommand.discardVisualCapture, {
          captureId: prev.captureId,
        })
      }
      return null
    })
    setPendingConfirm((prev) => {
      if (prev && shouldDiscard) {
        Ipc.send(ServiceWorkerCommand.discardVisualCapture, {})
      }
      return null
    })
  }, [])

  useEffect(() => {
    const runFlow = async (
      preselectedCommand?: RegionCaptureCommand,
      initialSnapshot?: { snapshotId: string; dataUrl: string },
      invocation?: RegionInvocationContext,
    ) => {
      closeAndDiscard(true)

      try {
        // Snapshot-first: when invoked with a preselected command, ensure we
        // have a full-viewport snapshot BEFORE showing the drag overlay so the
        // page stays full-width, moving content freezes, and pointerup can open
        // the side panel synchronously with a fresh user gesture.
        let snapshot = initialSnapshot
        if (preselectedCommand && !snapshot) {
          // Clear the visual text-selection highlight before capturing so the
          // screenshot shows the clean webpage. Any {{SelectedText}} payload
          // was already copied into `invocation.selectionText` before launch.
          try {
            window.getSelection()?.removeAllRanges()
          } catch {
            // Ignore selection-clearing errors on restricted documents.
          }
          // Wait for the dismissed selection popup and highlight to repaint out.
          await waitTwoFrames()
          const snapRes = await Ipc.send<undefined, CaptureSnapshotResult>(
            ServiceWorkerCommand.captureVisualSnapshot,
            undefined,
          )
          if (!snapRes?.ok) {
            toast("Visual Search", {
              description:
                snapRes?.message ?? "Failed to capture the current page.",
            })
            return
          }
          snapshot = {
            snapshotId: snapRes.snapshotId,
            dataUrl: snapRes.dataUrl,
          }
        }

        if (preselectedCommand && snapshot) {
          let dispatched = false
          let deferredConfirm = false
          const needsSidePanelGesture = isVisualSearchCommand(
            preselectedCommand,
          )
            ? preselectedCommand.visualSearchOption?.openMode ===
              OPEN_MODE.SIDE_PANEL
            : isPageActionCommand(preselectedCommand) &&
              preselectedCommand.pageActionOption?.openMode ===
                PAGE_ACTION_OPEN_MODE.SIDE_PANEL
          const selection = await startRegionSelection({
            frozenSnapshotUrl: snapshot.dataUrl,
            onValidPointerUp: (res) => {
              // Chromium expires transient user activation 5 seconds after
              // pointerdown, even while the mouse button is still held down.
              // On normal drags (<5s) open immediately; on >5s drags show a
              // minimal 1-click Search chip to acquire a fresh click gesture.
              const userActivationExpired =
                needsSidePanelGesture &&
                typeof navigator !== "undefined" &&
                navigator.userActivation?.isActive === false
              if (userActivationExpired) {
                deferredConfirm = true
                setPendingConfirm({
                  command: preselectedCommand,
                  snapshotId: snapshot!.snapshotId,
                  region: res.region,
                  viewport: res.viewport,
                  invocation,
                })
                return
              }
              dispatched = true
              Ipc.send<ExecuteVisualSearchFromSnapshotParam>(
                ServiceWorkerCommand.executeVisualSearchFromSnapshot,
                {
                  command: preselectedCommand,
                  snapshotId: snapshot!.snapshotId,
                  region: res.region,
                  viewport: res.viewport,
                  position: {
                    x: res.region.x,
                    y: res.region.y + res.region.height,
                  },
                  selectedText: invocation?.selectionText,
                  selectionFromClipboard: invocation?.selectionFromClipboard,
                  pageUrl: invocation?.pageUrl,
                  pageHtml: invocation?.pageHtml,
                  selectionHtml: invocation?.selectionHtml,
                },
              )
            },
          })
          if (!selection && !dispatched && !deferredConfirm) {
            Ipc.send(ServiceWorkerCommand.discardVisualCapture, {})
          }
          return
        }

        const selection = await startRegionSelection()
        if (!selection) return

        const regionCommands = commandsRef.current.filter((cmd) =>
          commandSupportsInput(cmd, "region"),
        )
        if (regionCommands.length === 0) {
          toast("Visual Search", {
            description: "No visual search commands are configured.",
          })
          return
        }

        const result = await Ipc.send<CaptureRegionParam, CaptureRegionResult>(
          ServiceWorkerCommand.captureRegion,
          {
            region: selection.region,
            viewport: selection.viewport,
          },
        )

        if (!result?.ok) {
          toast("Visual Search", {
            description:
              result?.message ?? "Failed to capture the selected region.",
          })
          return
        }

        setActive({
          captureId: result.captureId,
          region: selection.region,
        })
      } catch (err) {
        console.error("Region selection failed:", err)
        toast("Visual Search", {
          description: "Failed to start region selection.",
        })
      }
    }

    const handleStart = (
      param:
        | {
            command?: RegionCaptureCommand
            snapshotId?: string
            dataUrl?: string
            selectionText?: string
            selectionFromClipboard?: boolean
            pageUrl?: string
          }
        | undefined,
      _sender: unknown,
      response: (res: boolean) => void,
    ) => {
      response(true)
      const cmd = commandUsesRegionCapture(param?.command)
        ? param.command
        : undefined
      const initialSnapshot =
        param?.snapshotId && param?.dataUrl
          ? { snapshotId: param.snapshotId, dataUrl: param.dataUrl }
          : undefined
      void runFlow(cmd, initialSnapshot, {
        selectionText: param?.selectionText,
        selectionFromClipboard: param?.selectionFromClipboard,
        pageUrl: param?.pageUrl,
      })
      return false
    }

    const handleLocalStart = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          command?: RegionCaptureCommand
          selectionText?: string
          selectionFromClipboard?: boolean
          pageUrl?: string
          pageHtml?: string
          selectionHtml?: string
        }>
      ).detail
      const cmd = commandUsesRegionCapture(detail?.command)
        ? detail.command
        : undefined
      void runFlow(cmd, undefined, {
        selectionText: detail?.selectionText,
        selectionFromClipboard: detail?.selectionFromClipboard,
        pageUrl: detail?.pageUrl,
        pageHtml: detail?.pageHtml,
        selectionHtml: detail?.selectionHtml,
      })
    }

    const unsubscribe = Ipc.addListener(
      TabCommand.startRegionSelection,
      handleStart,
    )
    window.addEventListener(VISUAL_SEARCH_LOCAL_START_EVENT, handleLocalStart)
    return () => {
      unsubscribe()
      window.removeEventListener(
        VISUAL_SEARCH_LOCAL_START_EVENT,
        handleLocalStart,
      )
      cancelActiveRegionSelection()
    }
  }, [closeAndDiscard])

  useEffect(() => {
    if (!active && !pendingConfirm) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closeAndDiscard(true)
      }
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [active, pendingConfirm, closeAndDiscard])

  const handleConfirmClick = () => {
    if (!pendingConfirm) return
    const current = pendingConfirm
    setPendingConfirm(null)
    // Called synchronously inside the click handler so the fresh user gesture
    // opens the native side panel immediately.
    Ipc.send<ExecuteVisualSearchFromSnapshotParam>(
      ServiceWorkerCommand.executeVisualSearchFromSnapshot,
      {
        command: current.command,
        snapshotId: current.snapshotId,
        region: current.region,
        viewport: current.viewport,
        position: {
          x: current.region.x,
          y: current.region.y + current.region.height,
        },
        selectedText: current.invocation?.selectionText,
        selectionFromClipboard: current.invocation?.selectionFromClipboard,
        pageUrl: current.invocation?.pageUrl,
        pageHtml: current.invocation?.pageHtml,
        selectionHtml: current.invocation?.selectionHtml,
      },
    )
  }

  const contextValue = useMemo<ContextType>(
    () => ({
      side: userSettings.popupPlacement?.side ?? SIDE.bottom,
      align: userSettings.popupPlacement?.align ?? ALIGN.start,
      hasIconColor: usesIconColor(userSettings?.userStyles, isDarkTheme),
      inputMode: "region",
      captureId: active?.captureId,
      onCommandExecuted: () => closeAndDiscard(false),
    }),
    [active?.captureId, closeAndDiscard, isDarkTheme, userSettings],
  )

  if (pendingConfirm) {
    const left = Math.max(
      8,
      Math.min(
        window.innerWidth - 180,
        pendingConfirm.region.x + pendingConfirm.region.width - 140,
      ),
    )
    const top = Math.min(
      window.innerHeight - 48,
      pendingConfirm.region.y + pendingConfirm.region.height + 8,
    )
    return (
      <div
        role="dialog"
        aria-label="Confirm visual search"
        style={{
          position: "fixed",
          left: `${left}px`,
          top: `${top}px`,
          zIndex: 2147483647,
          display: "flex",
          gap: "6px",
          padding: "4px",
          borderRadius: "8px",
          background: isDarkTheme ? "#1f2937" : "#ffffff",
          border: `1px solid ${isDarkTheme ? "#374151" : "#d1d5db"}`,
          boxShadow: "0 4px 12px rgba(0,0,0,0.22)",
        }}
      >
        <button
          type="button"
          onClick={handleConfirmClick}
          style={{
            padding: "4px 12px",
            borderRadius: "6px",
            border: "none",
            background: "#2563eb",
            color: "#ffffff",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Search
        </button>
        <button
          type="button"
          onClick={() => closeAndDiscard(true)}
          style={{
            padding: "4px 8px",
            borderRadius: "6px",
            border: "none",
            background: "transparent",
            color: isDarkTheme ? "#d1d5db" : "#4b5563",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          Cancel
        </button>
      </div>
    )
  }

  if (!active) return null

  return (
    <>
      <div
        ref={setAnchorElm}
        style={{
          position: "fixed",
          left: `${active.region.x}px`,
          top: `${active.region.y}px`,
          width: `${active.region.width}px`,
          height: `${active.region.height}px`,
          pointerEvents: "none",
          zIndex: 2147483645,
        }}
      />
      <popupContext.Provider value={contextValue}>
        <Popover
          open={anchorElm != null}
          onOpenChange={(open) => {
            if (!open) closeAndDiscard(true)
          }}
        >
          <PopoverAnchor virtualRef={{ current: anchorElm }} />
          {anchorElm && (
            <PopoverContent
              side={SIDE.bottom}
              align={ALIGN.start}
              sideOffset={8}
              className={css.popup}
              onPointerDownOutside={() => closeAndDiscard(true)}
              onEscapeKeyDown={() => closeAndDiscard(true)}
            >
              <Menu />
            </PopoverContent>
          )}
        </Popover>
      </popupContext.Provider>
    </>
  )
}
