import {
  Ipc,
  ServiceWorkerCommand,
  SidePanelPendingAction,
} from "@/services/ipc"
import type { OpenSidePanelProps } from "@/services/chrome"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { getWindowPosition } from "@/services/screen"
import { isValidString } from "@/lib/utils"
import { toUrl } from "@/lib/url"
import { isPageActionCommand } from "@/lib/commandGuards"
import { PAGE_ACTION_OPEN_MODE, PAGE_ACTION_EVENT } from "@/const"
import { resolvePopupSize } from "@/services/option/defaultSettings"
import type { ActionExecuteParams, UrlParam } from "@/types"
import type { OpenAndRunProps } from "@/services/pageAction/serviceWorker"
import {
  INSERT,
  templateReferencesInsert,
  withClearBeforeFirstInput,
} from "@/services/pageAction"

type PageActionParams = {
  userVariables?: Array<{ name: string; value: string }>
}

export const PageAction = {
  async execute({
    selectionText,
    command,
    position,
    useSecondary,
    selectionFromClipboard,
    userVariables,
    pageUrl,
  }: ActionExecuteParams & PageActionParams) {
    if (!isPageActionCommand(command)) {
      console.error("command is not for PageAction.")
      return
    }

    if (!isValidString(command.pageActionOption.startUrl)) {
      console.error("searchUrl is not valid.")
      return
    }

    const effectiveUserVariables =
      userVariables ?? command.pageActionOption.userVariables

    // Discard an unsent input restored by the target page before the first
    // input, unless the command opts out (e.g. to append to existing text).
    const steps =
      command.pageActionOption.clearFirstInput === false
        ? command.pageActionOption.steps
        : withClearBeforeFirstInput(command.pageActionOption.steps)

    // Checks if any step needs clipboard data, directly or through a user variable
    const clipboardForSteps = steps.some(
      (step) =>
        step.param.type === PAGE_ACTION_EVENT.input &&
        templateReferencesInsert(
          step.param.value,
          INSERT.CLIPBOARD,
          effectiveUserVariables,
        ),
    )

    // Handle side panel mode: store pending steps in session storage, then open
    // the side panel. The service worker onConnect handler will pick up the pending
    // steps when the side panel content script establishes a port connection.
    if (
      command.pageActionOption.openMode === PAGE_ACTION_OPEN_MODE.SIDE_PANEL
    ) {
      // The start URL with its placeholders (%s, %pageUrl) replaced, as in the
      // other open modes. clipboardForSteps is left out: the clipboard for the
      // steps is read when the side panel connects (serviceWorker-sidePanel).
      // The URL itself needs it only when %s takes the clipboard text.
      const startUrl = command.pageActionOption.startUrl
      const sidePanelUrl: UrlParam = {
        searchUrl: startUrl,
        selectionText,
        selectionFromClipboard:
          !!selectionFromClipboard && startUrl.includes("%s"),
        pageUrl: pageUrl ?? "",
      }
      const pending: SidePanelPendingAction = {
        // When %s takes the clipboard text, it is still empty here, since only
        // the service worker can read the clipboard. The side panel opens the
        // URL resolved there, and this one is used for its origin.
        url: toUrl(sidePanelUrl),
        steps,
        selectedText: selectionText,
        srcUrl: pageUrl ?? "",
        clipboardText: "",
        selectionFromClipboard,
        clipboardForSteps,
        userVariables: effectiveUserVariables,
      }
      try {
        await Storage.set<SidePanelPendingAction>(
          SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
          pending,
        )
      } catch (e) {
        console.error("Failed to store pending side panel action:", e)
        return
      }
      Ipc.send<OpenSidePanelProps>(ServiceWorkerCommand.openSidePanel, {
        url: sidePanelUrl,
      })
      return
    }

    if (position === null) {
      console.error("position is null.")
      return
    }

    const url: UrlParam = {
      searchUrl: command.pageActionOption.startUrl,
      selectionText,
      selectionFromClipboard,
      clipboardForSteps,
      pageUrl: pageUrl ?? "",
    }

    const openMode = useSecondary
      ? command.pageActionOption.openMode === PAGE_ACTION_OPEN_MODE.TAB
        ? PAGE_ACTION_OPEN_MODE.WINDOW
        : command.pageActionOption.openMode === PAGE_ACTION_OPEN_MODE.WINDOW
          ? PAGE_ACTION_OPEN_MODE.TAB
          : PAGE_ACTION_OPEN_MODE.TAB // Open in new tab when secondary is pressed
      : command.pageActionOption.openMode

    const windowPosition = await getWindowPosition()

    Ipc.send<OpenAndRunProps>(ServiceWorkerCommand.openAndRunPageAction, {
      commandId: command.id,
      url,
      pageUrl: command.pageActionOption.pageUrl,
      steps,
      top: Math.floor(windowPosition.top + position.y),
      left: Math.floor(windowPosition.left + position.x),
      ...resolvePopupSize(command.popupOption),
      selectedText: selectionText,
      srcUrl: pageUrl ?? "",
      openMode,
      userVariables: effectiveUserVariables,
    })
  },
}
