import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Toaster, toast } from "sonner"

const getSection = vi.hoisted(() => vi.fn())
const updateUserStats = vi.hoisted(() => vi.fn(async () => true))
const ipcSend = vi.hoisted(() => vi.fn(async () => true))
const sendEvent = vi.hoisted(() => vi.fn())

vi.mock("@/services/settings/enhancedSettings", () => ({
  enhancedSettings: { getSection },
}))
vi.mock("@/services/settings/settings", () => ({
  Settings: { updateUserStats },
}))
vi.mock("@/services/ipc", () => ({
  Ipc: { send: ipcSend },
  ServiceWorkerCommand: { openOption: "openOption" },
}))
vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {
    COMMAND_ADD_HINT_SHOWN: "command_add_hint_shown",
    COMMAND_ADD_HINT_CLICK: "command_add_hint_click",
  },
  sendEvent,
}))
vi.mock("@/services/i18n", () => ({
  t: (key: string) => key,
}))

const { CommandAddHint } = await import("../CommandAddHint")
const { dispatchCommandExecuted } = await import(
  "@/components/onboarding/onboardingEvents"
)

const runCommand = () =>
  act(async () => {
    dispatchCommandExecuted({ commandId: "c1", commandType: "popup" as any })
  })

const renderHint = () =>
  render(
    <>
      <CommandAddHint />
      <Toaster />
    </>,
  )

describe("CommandAddHint", () => {
  beforeEach(() => {
    getSection.mockReset()
    updateUserStats.mockClear()
    ipcSend.mockClear()
    sendEvent.mockClear()
  })

  afterEach(() => {
    act(() => toast.dismiss())
    cleanup()
  })

  it("CAH-01: shows the hint once after the first command and saves that it was shown", async () => {
    getSection.mockResolvedValue({
      commandExecutionCount: 1,
      hasShownCommandAddHint: false,
    })
    renderHint()

    await runCommand()

    expect(await screen.findByTestId("command-add-hint")).toBeTruthy()
    expect(updateUserStats).toHaveBeenCalledWith(
      "hasShownCommandAddHint",
      expect.any(Function),
    )
    expect(sendEvent).toHaveBeenCalledWith(
      "command_add_hint_shown",
      {},
      expect.anything(),
    )
  })

  it("CAH-02: checks only the first command on the page", async () => {
    getSection.mockResolvedValue({
      commandExecutionCount: 0,
      hasShownCommandAddHint: false,
    })
    renderHint()

    await runCommand()
    await runCommand()

    expect(getSection).toHaveBeenCalledTimes(1)
  })

  it("CAH-03: does not show the hint once it has been shown", async () => {
    getSection.mockResolvedValue({
      commandExecutionCount: 0,
      hasShownCommandAddHint: true,
    })
    renderHint()

    await runCommand()

    expect(screen.queryByTestId("command-add-hint")).toBeNull()
    expect(updateUserStats).not.toHaveBeenCalled()
  })

  it("CAH-04: does not show the hint to users who have run commands before", async () => {
    getSection.mockResolvedValue({
      commandExecutionCount: 2,
      hasShownCommandAddHint: false,
    })
    renderHint()

    await runCommand()

    expect(screen.queryByTestId("command-add-hint")).toBeNull()
    expect(updateUserStats).not.toHaveBeenCalled()
  })

  it("CAH-05: opens the settings from the hint", async () => {
    getSection.mockResolvedValue({
      commandExecutionCount: 0,
      hasShownCommandAddHint: false,
    })
    renderHint()

    await runCommand()
    fireEvent.click(await screen.findByText("commandAddHint_open"))

    expect(ipcSend).toHaveBeenCalledWith("openOption")
    expect(sendEvent).toHaveBeenCalledWith(
      "command_add_hint_click",
      { event_label: "open_option" },
      expect.anything(),
    )
  })
})
