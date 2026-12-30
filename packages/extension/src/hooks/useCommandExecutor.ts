import { useState } from "react"
import { ExecState } from "@/const"
import type { Command, CommandTrigger, SelectionCommand } from "@/types"
import { execute } from "@/action"

type ItemState = {
  state: ExecState
  message?: string
}

type ExecuteCommandParams = {
  command: Command | SelectionCommand
  position: { x: number; y: number }
  selectionText: string
  target: Element | null
  useSecondary?: boolean
  selectionFromClipboard?: boolean
  captureId?: string
  trigger: CommandTrigger
}

export function useCommandExecutor() {
  const [itemState, setItemState] = useState<ItemState>({
    state: ExecState.NONE,
  })
  const [result, setResult] = useState<React.ReactNode>()

  const onChangeState = (state: ExecState, message?: string) => {
    setItemState({ state, message })
  }

  const executeCommandWithState = async ({
    command,
    position,
    selectionText,
    target,
    useSecondary = false,
    selectionFromClipboard = false,
    captureId,
    trigger,
  }: ExecuteCommandParams) => {
    if (itemState.state !== ExecState.NONE) {
      return
    }

    const res = await execute({
      command,
      position,
      selectionText,
      target,
      useSecondary,
      selectionFromClipboard,
      captureId,
      changeState: onChangeState,
      trigger,
    })

    if (res) {
      setResult(res)
    }
  }

  const clearResult = () => {
    setResult(undefined)
  }

  return {
    itemState,
    result,
    executeCommand: executeCommandWithState,
    clearResult,
  }
}
