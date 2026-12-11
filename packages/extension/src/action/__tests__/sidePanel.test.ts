import { describe, it, expect, vi, beforeEach } from "vitest"
import { SidePanel } from "../sidePanel"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { SPACE_ENCODING } from "@/const"

vi.mock("@/services/ipc", () => ({
  Ipc: {
    send: vi.fn(),
  },
  ServiceWorkerCommand: {
    openSidePanel: "openSidePanel",
  },
}))

describe("SidePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const command = {
    id: "test-command",
    openMode: "sidePanel",
    searchUrl: "https://example.com/search?q=%s",
  } as any

  it("SP-01: 正常系: 選択テキストの URL パラメータを Service Worker へ送る", async () => {
    await SidePanel.execute({
      command,
      selectionText: "hello",
      pageUrl: "https://page.example",
    } as any)

    expect(Ipc.send).toHaveBeenCalledWith(ServiceWorkerCommand.openSidePanel, {
      url: {
        searchUrl: command.searchUrl,
        spaceEncoding: SPACE_ENCODING.PLUS,
        selectionText: "hello",
        selectionFromClipboard: undefined,
        pageUrl: "https://page.example",
      },
    })
  })

  it("SP-02: 正常系: クリップボードはページで読まず、Service Worker に読ませる", async () => {
    const readText = vi.spyOn(navigator.clipboard, "readText")

    await SidePanel.execute({
      command,
      selectionText: "",
      selectionFromClipboard: true,
    } as any)

    expect(readText).not.toHaveBeenCalled()
    expect(Ipc.send).toHaveBeenCalledWith(
      ServiceWorkerCommand.openSidePanel,
      expect.objectContaining({
        url: expect.objectContaining({ selectionFromClipboard: true }),
      }),
    )
  })

  it("SP-03: 異常系: searchUrl が不正なら送らない", async () => {
    await SidePanel.execute({
      command: { ...command, searchUrl: "" },
      selectionText: "hello",
    } as any)

    expect(Ipc.send).not.toHaveBeenCalled()
  })
})
