import {
  Ipc,
  ServiceWorkerCommand,
  SidePanelPendingAction,
} from "@/services/ipc"
import type { OpenSidePanelProps } from "@/services/chrome"
import { enqueuePendingSidePanelAction } from "@/services/pageAction/serviceWorker-sidePanel"
import { getWindowPosition } from "@/services/screen"
import { getPageHtml, getSelectionHtml } from "@/services/dom"
import { isValidString } from "@/lib/utils"
import {
  isPageActionCommand,
  pageActionUsesCapturedImage,
} from "@/lib/commandGuards"
import { VISUAL_SEARCH_LOCAL_START_EVENT } from "@/action/visualSearch"
import { PAGE_ACTION_OPEN_MODE, PAGE_ACTION_EVENT } from "@/const"
import { resolvePopupSize } from "@/services/option/defaultSettings"
import type { ActionExecuteParams, UrlParam } from "@/types"
import type { OpenAndRunProps } from "@/services/pageAction/serviceWorker"
import {
  INSERT,
  templateReferencesInsert,
  toInsertTemplate,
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
    captureId,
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

    const needPageHtml = steps.some(
      (step) =>
        step.param.type === PAGE_ACTION_EVENT.filePaste &&
        step.param.value.includes(toInsertTemplate(INSERT.PAGE_HTML)),
    )
    const needSelectionHtml = steps.some(
      (step) =>
        step.param.type === PAGE_ACTION_EVENT.filePaste &&
        step.param.value.includes(toInsertTemplate(INSERT.SELECTION_HTML)),
    )
    const domAvailable = typeof document !== "undefined"
    const pageHtml = needPageHtml && domAvailable ? getPageHtml() : undefined
    const selectionHtml =
      needSelectionHtml && domAvailable ? getSelectionHtml() : undefined

    // When a Page Action consumes {{CapturedImage}} and no capture exists yet,
    // trigger the snapshot-first region selector while preserving any selected
    // text, clipboard fallback flag, origin URL, HTML attachments, and user variables.
    if (!captureId && pageActionUsesCapturedImage(command)) {
      window.dispatchEvent(
        new CustomEvent(VISUAL_SEARCH_LOCAL_START_EVENT, {
          detail: {
            command,
            selectionText,
            selectionFromClipboard,
            pageUrl: pageUrl ?? "",
            pageHtml,
            selectionHtml,
            userVariables: effectiveUserVariables,
          },
        }),
      )
      return
    }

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
      const pending: SidePanelPendingAction = {
        url: command.pageActionOption.startUrl,
        steps,
        selectedText: selectionText,
        srcUrl: pageUrl ?? "",
        clipboardText: "",
        selectionFromClipboard,
        clipboardForSteps,
        pageHtml,
        selectionHtml,
        userVariables: effectiveUserVariables,
      }
      try {
        await enqueuePendingSidePanelAction(pending)
      } catch (e) {
        console.error("Failed to store pending side panel action:", e)
        return
      }
      Ipc.send<OpenSidePanelProps>(ServiceWorkerCommand.openSidePanel, {
        url: command.pageActionOption.startUrl,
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
      pageHtml,
      selectionHtml,
      userVariables: effectiveUserVariables,
    })
  },
}
