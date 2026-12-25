import { describe, it, expect, beforeEach, vi } from "vitest"
import { Copy } from "../copy"
import { ExecState, OPEN_MODE } from "@/const"
import type { CopyCommand } from "@/types"

const write = vi.fn(async () => {})
const changeState = vi.fn()

const run = (option: Partial<CopyCommand>) =>
  Copy.execute({
    command: {
      id: "copy",
      openMode: OPEN_MODE.COPY,
      copyOption: "text",
      ...option,
    } as CopyCommand,
    selectionText: "hello",
    position: null,
    changeState,
  })

describe("Copy", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("ClipboardItem", vi.fn())
    vi.stubGlobal("navigator", { clipboard: { write } })
  })

  it("CP-01: 正常系: 設定が未保存なら Copied! を通知する", async () => {
    await run({})
    expect(write).toHaveBeenCalledTimes(1)
    expect(changeState).toHaveBeenCalledWith(ExecState.SUCCESS, "Copied!")
  })

  it("CP-02: 正常系: 通知がオフならコピーだけ行い、メッセージを渡さない", async () => {
    await run({ showCopiedMessage: false })
    expect(write).toHaveBeenCalledTimes(1)
    expect(changeState).toHaveBeenCalledWith(ExecState.SUCCESS, undefined)
  })

  it("CP-03: 異常系: コピーに失敗したら成功を通知しない", async () => {
    write.mockRejectedValueOnce(new Error("denied"))
    await expect(run({})).rejects.toThrow("denied")
    expect(changeState).not.toHaveBeenCalledWith(
      ExecState.SUCCESS,
      expect.anything(),
    )
  })

  it("CP-04: 異常系: コピーに失敗したら失敗を通知し、実行中の状態を残さない", async () => {
    write.mockRejectedValueOnce(new Error("denied"))
    await expect(run({})).rejects.toThrow("denied")
    expect(changeState).toHaveBeenCalledWith(ExecState.FAIL, "Failed...")
    expect(changeState).toHaveBeenLastCalledWith(ExecState.NONE)
  })
})
