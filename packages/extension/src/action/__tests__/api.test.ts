import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { ExecState, OPEN_MODE, SPACE_ENCODING } from "@/const"
import type { ApiCommand } from "@/types"

const send = vi.hoisted(() => vi.fn())
vi.mock("@/services/ipc", () => ({
  Ipc: { send },
  ServiceWorkerCommand: { execApi: "execApi" },
}))
vi.mock("@/services/chrome", () => ({ getCurrentTab: vi.fn() }))

import { Api } from "../api"

const changeState = vi.fn()

const run = (option: Partial<ApiCommand> = {}) =>
  Api.execute({
    command: {
      id: "api",
      openMode: OPEN_MODE.API,
      searchUrl: "https://api.example.com/?q=%s",
      fetchOptions: '{"method":"POST"}',
      variables: [{ name: "key", value: "1" }],
      ...option,
    } as ApiCommand,
    selectionText: "hello",
    position: null,
    changeState,
    pageUrl: "https://example.com/page",
  })

describe("Api", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.spyOn(console, "error").mockImplementation(() => {})
    send.mockResolvedValue({ ok: true, res: null })
    document.title = "Page"
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("API-01: 正常系: ページの情報とともにリクエストし、成功を通知して状態を戻す", async () => {
    await run()
    expect(send).toHaveBeenCalledWith("execApi", {
      url: {
        searchUrl: "https://api.example.com/?q=%s",
        selectionText: "hello",
        selectionFromClipboard: false,
        spaceEncoding: SPACE_ENCODING.PLUS,
        pageUrl: "https://example.com/page",
      },
      pageUrl: "https://example.com/page",
      pageTitle: "Page",
      fetchOptions: '{"method":"POST"}',
      variables: [{ name: "key", value: "1" }],
    })

    await vi.runAllTimersAsync()
    expect(changeState.mock.calls).toEqual([
      [ExecState.EXECUTING],
      [ExecState.SUCCESS, "Success!"],
      [ExecState.NONE],
    ])
  })

  it("API-02: 正常系: Fetch Options と変数が未設定でもリクエストする", async () => {
    await run({ fetchOptions: "", variables: undefined })
    expect(send).toHaveBeenCalledWith(
      "execApi",
      expect.objectContaining({ fetchOptions: "{}", variables: [] }),
    )
  })

  it.each([
    ["失敗の応答", () => send.mockResolvedValue({ ok: false, res: "error" })],
    ["通信エラー", () => send.mockRejectedValue(new Error("no reply"))],
  ])("API-03: 異常系: %sなら失敗を通知して状態を戻す", async (_, setup) => {
    setup()
    await run()
    await vi.runAllTimersAsync()
    expect(changeState.mock.calls).toEqual([
      [ExecState.EXECUTING],
      [ExecState.FAIL, "Failed..."],
      [ExecState.NONE],
    ])
  })

  it("API-04: 異常系: URLが無効なら実行中の状態にしない", async () => {
    await run({ searchUrl: "" })
    expect(send).not.toHaveBeenCalled()
    expect(changeState).not.toHaveBeenCalled()
  })
})
