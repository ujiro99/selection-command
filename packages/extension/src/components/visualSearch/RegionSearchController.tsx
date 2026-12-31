import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ALIGN, SIDE } from "@/const"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { Menu } from "@/components/menu/Menu"
import { useSettingsWithImageCache } from "@/hooks/useSettingsWithImageCache"
import { useThemeContext } from "@/hooks/useTheme"
import { usesIconColor } from "@/services/option/userStyles"
import { popupContext, type ContextType } from "@/hooks/usePopupContext"
import { commandSupportsInput, isVisualSearchCommand } from "@/lib/commandGuards"
import { VISUAL_SEARCH_LOCAL_START_EVENT } from "@/action/visualSearch"
import { Ipc, ServiceWorkerCommand, TabCommand } from "@/services/ipc"
import {
  cancelActiveRegionSelection,
  startRegionSelection,
} from "@/services/visualSearch/regionOverlay"
import type {
  CaptureRegionParam,
  CaptureRegionResult,
  ExecuteVisualSearchParam,
} from "@/services/visualSearch/serviceWorker"
import type { ViewportRect } from "@/services/visualSearch/geometry"
import type { VisualSearchCommand } from "@/types"
import css from "@/components/Popup.module.css"

type ActiveRegionPopup = {
  captureId: string
  region: ViewportRect
}

/**
 * Listens for TabCommand.startRegionSelection, runs the region drag overlay,
 * captures the region via the service worker, and displays the existing Menu
 * component filtered to region-compatible commands.
 */
export function RegionSearchController(): JSX.Element | null {
  const { commands, userSettings } = useSettingsWithImageCache()
  const isDarkTheme = useThemeContext() === "dark"
  const [active, setActive] = useState<ActiveRegionPopup | null>(null)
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
  }, [])

  useEffect(() => {
    const runFlow = (preselectedCommand?: VisualSearchCommand) => {
      closeAndDiscard(true)

      const cancelPreOpenIfNeeded = () => {
        if (preselectedCommand) {
          Ipc.send(ServiceWorkerCommand.discardVisualCapture, {
            cancelPreOpen: true,
          })
        }
      }

      startRegionSelection()
        .then(async (selection) => {
          if (!selection) {
            cancelPreOpenIfNeeded()
            return
          }

          if (!preselectedCommand) {
            const regionCommands = commandsRef.current.filter((cmd) =>
              commandSupportsInput(cmd, "region"),
            )
            if (regionCommands.length === 0) {
              toast("Visual Search", {
                description: "No visual search commands are configured.",
              })
              return
            }
          }

          const result = await Ipc.send<
            CaptureRegionParam,
            CaptureRegionResult
          >(ServiceWorkerCommand.captureRegion, {
            region: selection.region,
            viewport: selection.viewport,
          })

          if (!result?.ok) {
            cancelPreOpenIfNeeded()
            toast("Visual Search", {
              description:
                result?.message ?? "Failed to capture the selected region.",
            })
            return
          }

          // When a specific Visual Search command was already chosen (from a
          // pinned context menu, shortcut slot, or normal popup), execute it
          // immediately without requiring a second command selection.
          if (preselectedCommand) {
            await Ipc.send<ExecuteVisualSearchParam>(
              ServiceWorkerCommand.executeVisualSearch,
              {
                command: preselectedCommand,
                captureId: result.captureId,
                position: {
                  x: selection.region.x,
                  y: selection.region.y + selection.region.height,
                },
              },
            )
            return
          }

          setActive({
            captureId: result.captureId,
            region: selection.region,
          })
        })
        .catch((err) => {
          cancelPreOpenIfNeeded()
          console.error("Region selection failed:", err)
          toast("Visual Search", {
            description: "Failed to start region selection.",
          })
        })
    }

    const handleStart = (
      param: { command?: VisualSearchCommand } | undefined,
      _sender: unknown,
      response: (res: boolean) => void,
    ) => {
      response(true)
      const cmd = isVisualSearchCommand(param?.command)
        ? param.command
        : undefined
      runFlow(cmd)
      return false
    }

    const handleLocalStart = (event: Event) => {
      const detail = (event as CustomEvent<{ command?: VisualSearchCommand }>)
        .detail
      const cmd = isVisualSearchCommand(detail?.command)
        ? detail.command
        : undefined
      runFlow(cmd)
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
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closeAndDiscard(true)
      }
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [active, closeAndDiscard])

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
