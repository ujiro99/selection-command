import { describe, it, expect, beforeEach, vi } from "vitest"
import { renderHook } from "@testing-library/react"
import { KEYBOARD, POPUP_ENABLED } from "@/const"
import type { Command, PageRule } from "@/types"

const command = { id: "cmd-1", title: "Search" } as Command

const mocks = vi.hoisted(() => ({
  settings: {} as any,
  pageRule: undefined as PageRule | undefined,
  commands: [] as Command[],
  selectionText: "",
  executeCommand: vi.fn(),
  suppressMenu: vi.fn(),
}))

vi.mock("@/hooks/useSettings", () => ({
  useUserSettings: () => ({
    userSettings: mocks.settings,
    pageRule: mocks.pageRule,
  }),
  useSection: () => ({ data: mocks.commands }),
}))

vi.mock("@/hooks/useSelectContext", () => ({
  useSelectContext: () => ({
    target: null,
    suppressMenu: mocks.suppressMenu,
  }),
}))

vi.mock("@/hooks/useCommandExecutor", () => ({
  useCommandExecutor: () => ({ executeCommand: mocks.executeCommand }),
}))

vi.mock("@/services/dom", () => ({
  getSelectionText: () => mocks.selectionText,
}))

import { useDetectInstantCommand } from "../useDetectInstantCommand"

const mouseUp = (init: MouseEventInit = {}) => {
  window.dispatchEvent(
    new MouseEvent("mouseup", { clientX: 10, clientY: 20, ...init }),
  )
}

describe("useDetectInstantCommand", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.settings = {
      instantCommand: {
        enabled: true,
        commandId: command.id,
        modifierKey: KEYBOARD.SHIFT,
      },
    }
    mocks.pageRule = undefined
    mocks.commands = [command]
    mocks.selectionText = "hello"
  })

  it("DIC-01: runs the command and suppresses the menu on modifier + selection", () => {
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.suppressMenu).toHaveBeenCalledWith("hello")
    expect(mocks.executeCommand).toHaveBeenCalledWith({
      command,
      position: { x: 10, y: 20 },
      selectionText: "hello",
      target: null,
    })
  })

  it("DIC-02: does nothing without the modifier key", () => {
    renderHook(() => useDetectInstantCommand())
    mouseUp()

    expect(mocks.executeCommand).not.toHaveBeenCalled()
    expect(mocks.suppressMenu).not.toHaveBeenCalled()
  })

  it("DIC-03: does nothing when no text is selected at mouseup", () => {
    mocks.selectionText = ""
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })

  it("DIC-04: does nothing when the feature is disabled", () => {
    mocks.settings.instantCommand.enabled = false
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })

  it("DIC-05: does nothing when the command does not exist", () => {
    mocks.commands = []
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })

  it("DIC-06: does nothing on a page where a page rule disables the menu", () => {
    mocks.pageRule = { popupEnabled: POPUP_ENABLED.DISABLE } as PageRule
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })

  it("DIC-07: removes the listener on unmount", () => {
    const { unmount } = renderHook(() => useDetectInstantCommand())
    unmount()
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })
})
