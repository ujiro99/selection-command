import { sleep, isEmpty } from "@/lib/utils"
import { isCopyCommand } from "@/lib/commandGuards"
import { getSelectionText } from "@/services/dom"
import type { ExecuteCommandParams } from "@/types"
import { ExecState } from "@/const"

async function setClipboard(text: string) {
  const type = "text/plain"
  const blob = new Blob([text], { type })
  const data = [new ClipboardItem({ [type]: blob })]
  await navigator.clipboard.write(data)
}

export const Copy = {
  async execute({
    selectionText,
    useSecondary,
    command,
    changeState = () => {},
  }: ExecuteCommandParams) {
    if (!isCopyCommand(command)) {
      console.error("command is not for Copy.")
      return
    }

    changeState(ExecState.EXECUTING)
    const currentText = getSelectionText()

    let mode = command.copyOption ?? "default"
    if (useSecondary) {
      if (mode === "default") {
        mode = "text"
      } else {
        mode = "default"
      }
    }

    try {
      // Write the text directly when nothing is selected now, or when the
      // browser refuses the native copy.
      if (
        mode === "text" ||
        isEmpty(currentText) ||
        !document.execCommand("copy")
      ) {
        await setClipboard(selectionText)
      }
      changeState(
        ExecState.SUCCESS,
        command.showCopiedMessage === false ? undefined : "Copied!",
      )
    } catch (e) {
      changeState(ExecState.FAIL, "Failed...")
      throw e
    } finally {
      // Always reset the state: callers ignore every command until then.
      await sleep(500)
      changeState(ExecState.NONE)
    }
  },
}
