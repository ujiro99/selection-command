import { describe, it, expect, vi, beforeEach } from "vitest"

const send = vi.fn()
vi.mock("@/services/ipc", () => ({
  Ipc: { send: (...args: unknown[]) => send(...args) },
  ServiceWorkerCommand: { openHoverCardWindow: "openHoverCardWindow" },
}))

import { openHoverCardWindow } from "../openWindow"
import { HoverCard } from "@/action/hoverCard"
import { OPEN_MODE } from "@/const"
import type { HoverCardCommand } from "@/types"

const command = {
  id: "cmd-1",
  title: "Translate",
  openMode: OPEN_MODE.HOVER_CARD,
  hoverCardOption: { provider: "translate" },
  popupOption: { width: 500, height: 400 },
} as unknown as HoverCardCommand

describe("openHoverCardWindow", () => {
  beforeEach(() => {
    send.mockReset()
    vi.stubGlobal("screenX", 100)
    vi.stubGlobal("screenY", 50)
    vi.stubGlobal("outerHeight", 900)
    vi.stubGlobal("innerHeight", 800)
  })

  it("HC-OW-01: places the window content where the card was", () => {
    openHoverCardWindow(command, "Bonjour", { x: 200, y: 300 })
    const [name, props] = send.mock.calls[0]
    expect(name).toBe("openHoverCardWindow")
    // Page offset + browser UI (100) - the window's title bar (28).
    expect(props).toMatchObject({
      commandId: "cmd-1",
      text: "Bonjour",
      left: 300,
      top: 50 + 100 + 300 - 28,
      width: 500,
      height: 400,
    })
  })

  it("HC-OW-02: a command run from the context menu or a shortcut opens the window", async () => {
    await HoverCard.execute({
      command,
      selectionText: "Hola",
      position: { x: 10, y: 20 },
    } as never)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][1]).toMatchObject({ text: "Hola", left: 110 })
  })
})
