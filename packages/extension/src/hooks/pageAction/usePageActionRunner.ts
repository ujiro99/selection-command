import { useEffect } from "react"
import {
  PageActionDispatcher,
  BackgroundTabPageActionDispatcher,
  PageAction,
} from "@/services/pageAction"
import type { ExecPageAction } from "@/services/ipc"
import { Ipc, TabCommand } from "@/services/ipc"
import { debounceDOMChange } from "@/services/dom"
import { usePageActionContext } from "@/hooks/pageAction/usePageActionContext"
import { PAGE_ACTION_CONTROL, PAGE_ACTION_OPEN_MODE } from "@/const"
import {
  startAiPromptProbe,
  logAiPromptTiming,
} from "@/services/pageAction/aiPromptTiming"

export function usePageActionRunner() {
  const { setContextData, status } = usePageActionContext()

  useEffect(() => {
    const listener = (param: any, _sender: any, response: any) => {
      console.debug("Received TabCommand.execPageAction:", param)
      execute(param).then((result) => {
        response(result)
      })
      return true
    }
    console.debug("Adding listener for TabCommand.execPageAction")
    return Ipc.addListener(TabCommand.execPageAction, listener)
  }, [])

  useEffect(() => {
    if (status != null) {
      setContextData({ isRunning: true })
    } else {
      setContextData({ isRunning: false })
    }
  }, [setContextData, status])

  const execute = async (
    message: ExecPageAction.Message,
  ): Promise<ExecPageAction.Return> => {
    const {
      step,
      srcUrl,
      selectedText,
      clipboardText,
      openMode,
      userVariables,
      pageHtml,
      selectionHtml,
    } = message
    const type = step.param.type

    // Development builds only: measure the AI service's page around submit.
    if (
      type === PAGE_ACTION_CONTROL.start &&
      (step.param as PageAction.Start).mode === "aiPrompt"
    ) {
      // Not awaited: looking up the service must not delay the step it times.
      startAiPromptProbe().catch((e) =>
        console.warn("[AiPromptTiming] probe failed", e),
      )
    }
    logAiPromptTiming(`step "${step.param.label}": received`)

    // Select dispatcher based on openMode
    const dispatcher =
      openMode === PAGE_ACTION_OPEN_MODE.BACKGROUND_TAB
        ? BackgroundTabPageActionDispatcher
        : PageActionDispatcher

    // Wait for the DOM to be updated.
    if (type !== PAGE_ACTION_CONTROL.end) {
      await debounceDOMChange(type)
    }

    let result = false
    let msg: string | undefined
    try {
      switch (type) {
        case "start":
          result = true
          break
        case "navigate":
          ;[result, msg] = await dispatcher.navigate(
            step.param as PageAction.Navigate,
          )
          break
        case "click":
          ;[result, msg] = await dispatcher.click(
            step.param as PageAction.Click,
          )
          break
        case "doubleClick":
          ;[result, msg] = await dispatcher.doubleClick(
            step.param as PageAction.Click,
          )
          break
        case "tripleClick":
          ;[result, msg] = await dispatcher.tripleClick(
            step.param as PageAction.Click,
          )
          break
        case "keyboard":
          ;[result, msg] = await dispatcher.keyboard(
            step.param as PageAction.Keyboard,
          )
          break
        case "input":
          ;[result, msg] = await dispatcher.input({
            ...step.param,
            srcUrl,
            selectedText,
            clipboardText,
            userVariables,
          } as PageAction.InputExec)
          break
        case "filePaste":
          ;[result, msg] = await dispatcher.filePaste({
            ...step.param,
            pageHtml,
            selectionHtml,
          } as PageAction.FilePasteExec)
          break
        case "scroll":
          ;[result, msg] = await dispatcher.scroll(
            step.param as PageAction.Scroll,
          )
          break
        case "end":
          result = true
          break
        default:
          console.warn(`Unknown action type: ${type}`)
          break
      }
    } catch (e) {
      console.error(e)
      msg = `${e}`
    }
    logAiPromptTiming(`step "${step.param.label}": done`, { result, msg })
    return { result, message: msg }
  }
}
