import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, fireEvent } from "@testing-library/react"
import { OPEN_MODE } from "@/const"
import type { HoverCardWindowState } from "@/services/hoverCard/window"

let windowState: HoverCardWindowState | null = null
vi.mock("@/services/hoverCard/window", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverCardWindowStore: {
    get: async () => windowState,
    subscribe: () => () => {},
  },
}))

let commands: unknown[] | null = null
vi.mock("@/hooks/useSettings", () => ({
  useSection: () => ({ data: commands }),
  useUserSettings: () => ({ userSettings: {} }),
}))

const loadHoverCard = vi.fn()
vi.mock("@/services/hoverCard", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadHoverCard: (...args: unknown[]) => loadHoverCard(...args),
}))

const send = vi.fn()
vi.mock("@/services/ipc", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Ipc: { send: (...args: unknown[]) => send(...args) },
}))

vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {},
  sendEvent: vi.fn(),
}))

import { HoverCardWindow } from "../HoverCardWindow"

const command = (wordLookup?: boolean) => ({
  id: "cmd-1",
  title: "Translate",
  openMode: OPEN_MODE.HOVER_CARD,
  hoverCardOption: { provider: "translate", targetLanguage: "ja", wordLookup },
})

const loadedOption = () => loadHoverCard.mock.calls.at(-1)?.[0]

describe("HoverCardWindow", () => {
  beforeEach(() => {
    loadHoverCard.mockReset()
    loadHoverCard.mockResolvedValue(<p>result</p>)
    send.mockReset()
    windowState = {
      windowId: 1,
      commandId: "cmd-1",
      option: { provider: "translate", targetLanguage: "ja" },
      title: "Translate",
      text: "running",
      pageLang: "en",
    }
    commands = null
  })

  it("HCW-01: uses the option the window was opened with until commands load", async () => {
    render(<HoverCardWindow />)
    await waitFor(() => expect(loadHoverCard).toHaveBeenCalled())
    expect(loadedOption()).toMatchObject({ provider: "translate" })
    expect(loadedOption().wordLookup).toBeUndefined()
  })

  it("HCW-02: follows the command's current option", async () => {
    commands = [command(true)]
    render(<HoverCardWindow />)
    await waitFor(() => expect(loadHoverCard).toHaveBeenCalled())
    expect(loadedOption()).toMatchObject({ wordLookup: true })
  })

  it("HCW-03: suggests the dictionary for a single word and opens the editor", async () => {
    commands = [command(false)]
    render(<HoverCardWindow />)
    const hint = await screen.findByRole("button", {
      name: /HoverCard_wordLookupHint/,
    })
    fireEvent.click(hint)
    expect(send).toHaveBeenCalledWith(expect.anything(), {
      editCommandId: "cmd-1",
    })
  })

  it("HCW-04: does not suggest it once the dictionary is on", async () => {
    commands = [command(true)]
    render(<HoverCardWindow />)
    await screen.findByText("result")
    expect(
      screen.queryByRole("button", { name: /HoverCard_wordLookupHint/ }),
    ).toBeNull()
  })
})
