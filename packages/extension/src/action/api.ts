import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { getCurrentTab } from "@/services/chrome"
import { sleep, isServiceWorker, isValidString } from "@/lib/utils"
import { toUrl } from "@/lib/url"
import { isApiCommand } from "@/lib/commandGuards"
import type { ExecuteCommandParams } from "@/types"
import { ExecState, SPACE_ENCODING } from "@/const"

/** Title of the page the command runs on. */
async function getPageTitle(): Promise<string> {
  if (!isServiceWorker()) return document.title
  try {
    return (await getCurrentTab())?.title ?? ""
  } catch (error) {
    console.warn("Failed to get current tab info:", error)
    return ""
  }
}

export const Api = {
  async execute({
    command,
    selectionText,
    changeState = () => {},
    pageUrl = "",
  }: ExecuteCommandParams) {
    // Check before the state changes: callers ignore every command until the
    // state is reset.
    if (!isApiCommand(command)) {
      console.error("command is not for Api.")
      return
    }

    if (!isValidString(command.searchUrl)) {
      console.error("searchUrl is not valid.")
      return
    }

    changeState(ExecState.EXECUTING)

    const pageTitle = await getPageTitle()

    // Not awaited: the caller does not wait for the response.
    Ipc.send(ServiceWorkerCommand.execApi, {
      url: toUrl({
        searchUrl: command.searchUrl,
        selectionText: selectionText,
        spaceEncoding: command.spaceEncoding ?? SPACE_ENCODING.PLUS,
      }),
      pageUrl,
      pageTitle,
      selectionText: selectionText,
      // Both are optional in the settings.
      fetchOptions: command.fetchOptions?.trim() || "{}",
      variables: command.variables ?? [],
    })
      .then(({ ok, res }) => {
        if (ok) {
          changeState(ExecState.SUCCESS, "Success!")
        } else {
          console.error(res)
          changeState(ExecState.FAIL, "Failed...")
        }
      })
      .catch((e) => {
        console.error("Failed to call the API:", e)
        changeState(ExecState.FAIL, "Failed...")
      })
      .then(() => sleep(1500))
      .then(() => {
        changeState(ExecState.NONE)
      })
  },
}
