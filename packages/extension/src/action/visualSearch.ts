import { isVisualSearchCommand } from "@/lib/commandGuards"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import type { ActionExecuteParams, VisualSearchCommand } from "@/types"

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
    if (!captureId) {
      console.error("Missing captureId for visual search execution.")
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
