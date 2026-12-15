import { isValidString } from "@/lib/utils"
import { SPACE_ENCODING } from "@/const"
import type { ActionExecuteParams } from "@/types"
import type { OpenSidePanelProps } from "@/services/chrome"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"

export const SidePanel = {
  async execute({
    selectionText,
    command,
    selectionFromClipboard,
    pageUrl,
  }: ActionExecuteParams) {
    if (!isValidString(command.searchUrl)) {
      console.error("searchUrl is not valid.")
      return
    }

    // The URL is built in the service worker, which reads the clipboard
    // through the offscreen document when needed. The page can't read it once
    // the side panel has the focus, e.g. when it was pre-opened for a shortcut.
    Ipc.send<OpenSidePanelProps>(ServiceWorkerCommand.openSidePanel, {
      url: {
        searchUrl: command.searchUrl,
        spaceEncoding: command.spaceEncoding ?? SPACE_ENCODING.PLUS,
        selectionText,
        selectionFromClipboard,
        pageUrl: pageUrl ?? "",
      },
    })
  },
}
