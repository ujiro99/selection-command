import { OPEN_MODE } from "@/const"
import { isVisualSearchCommand } from "@/lib/commandGuards"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import type { ActionExecuteParams, VisualSearchCommand } from "@/types"

export const VISUAL_SEARCH_LOCAL_START_EVENT =
  "selection-command:start-region-selection"

export type ExecuteVisualSearchParams = {
  command: VisualSearchCommand
  captureId: string
  position?: { x: number; y: number } | null
}

export const VisualSearch = {
  async execute({ command, captureId, position }: ActionExecuteParams) {
    if (!isVisualSearchCommand(command)) {
      console.error("Invalid visual search command.")
      return
    }

    // When invoked from the normal text-selection popup (no captureId yet),
    // preserve the popup click's user gesture by pre-opening the side panel
    // synchronously BEFORE the region drag overlay starts. That also ensures
    // any viewport resize finishes before the user draws the region.
    if (!captureId) {
      if (command.visualSearchOption?.openMode === OPEN_MODE.SIDE_PANEL) {
        Ipc.send(ServiceWorkerCommand.preOpenVisualSearchSidePanel)
      }
      window.dispatchEvent(
        new CustomEvent(VISUAL_SEARCH_LOCAL_START_EVENT, {
          detail: { command },
        }),
      )
      return
    }

    // Call Ipc.send synchronously (no prior await) so the popup click's user
    // gesture survives to chrome.sidePanel.open() in the service worker.
    Ipc.send<ExecuteVisualSearchParams>(
      ServiceWorkerCommand.executeVisualSearch,
      {
        command,
        captureId,
        position: position ?? null,
      },
    )
  },
}
