import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"
import {
  APP_ID,
  ExecState,
  KEYBOARD,
  NO_MODIFIER_KEY,
  OPEN_MODE,
  PAGE_ACTION_OPEN_MODE,
  POPUP_ENABLED,
} from "@/const"
import type { Command, PageRule } from "@/types"

const command = { id: "cmd-1", title: "Search" } as Command

const mocks = vi.hoisted(() => ({
  settings: {} as any,
  pageRule: undefined as PageRule | undefined,
  commands: [] as Command[],
  selectionText: "",
  inDisabledArea: false,
  isUserEvent: true,
  executeCommand: vi.fn(),
  suppressMenu: vi.fn(),
  keepSidePanelOnClick: vi.fn(),
  urls: [] as string[],
}))

vi.mock("@/hooks/useSettings", () => ({
  useUserSettings: () => ({
    userSettings: mocks.settings,
    pageRule: mocks.pageRule,
  }),
  useSection: () => ({ data: mocks.commands }),
}))

vi.mock("@/hooks/useSelectContext", () => ({
  useSelectContext: () => ({ suppressMenu: mocks.suppressMenu }),
}))

// Events dispatched by a test are never trusted.
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  isUserEvent: () => mocks.isUserEvent,
}))

vi.mock("@/hooks/useSidePanelAutoClose", () => ({
  keepSidePanelOnClick: mocks.keepSidePanelOnClick,
}))

vi.mock("@/action", () => ({ execute: mocks.executeCommand }))

vi.mock("@/services/dom", () => ({
  getSelectionElement: () => null,
  getSelectionText: () => mocks.selectionText,
  isSelectionInDisabledArea: () => mocks.inDisabledArea,
  urlsInSelection: () => mocks.urls,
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
    mocks.executeCommand.mockResolvedValue(undefined)
    mocks.settings = {
      instantCommand: {
        commandId: command.id,
        modifierKey: KEYBOARD.SHIFT,
      },
    }
    mocks.pageRule = undefined
    mocks.commands = [command]
    mocks.selectionText = "hello"
    mocks.inDisabledArea = false
    mocks.isUserEvent = true
  })

  afterEach(() => {
    vi.unstubAllGlobals()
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
      trigger: "instant_command",
      changeState: expect.any(Function),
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

  it("DIC-04: does nothing in an area where the page disables the menu", () => {
    mocks.inDisabledArea = true
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
    expect(mocks.suppressMenu).not.toHaveBeenCalled()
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

  it("DIC-08: ignores the right button and the UI of the extension", () => {
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true, button: 2 })

    const host = document.createElement("div")
    host.id = APP_ID
    document.body.appendChild(host)
    host.dispatchEvent(
      new MouseEvent("mouseup", { shiftKey: true, bubbles: true }),
    )
    host.remove()

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })

  it.each([
    { os: "Windows", userAgent: "Windows NT 10.0", key: { ctrlKey: true } },
    { os: "Mac", userAgent: "Macintosh", key: { metaKey: true } },
  ])(
    "DIC-12: uses Ctrl, or Command on Mac, until the modifier key is chosen ($os)",
    ({ userAgent, key }) => {
      vi.stubGlobal("navigator", { userAgent })
      mocks.settings.instantCommand.modifierKey = undefined
      renderHook(() => useDetectInstantCommand())
      mouseUp()
      mouseUp({ shiftKey: true })
      expect(mocks.executeCommand).not.toHaveBeenCalled()

      mouseUp(key)
      expect(mocks.executeCommand).toHaveBeenCalledTimes(1)
    },
  )

  it("DIC-15: does nothing on a click with the modifier key while a text is selected", () => {
    renderHook(() => useDetectInstantCommand())
    window.dispatchEvent(new MouseEvent("mousedown", { shiftKey: true }))
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
    expect(mocks.suppressMenu).not.toHaveBeenCalled()
  })

  it("DIC-16: runs the command even when the propagation of mouseup is stopped", () => {
    renderHook(() => useDetectInstantCommand())
    const stop = (e: Event) => e.stopPropagation()
    document.addEventListener("mouseup", stop)
    document.body.dispatchEvent(
      new MouseEvent("mouseup", { shiftKey: true, bubbles: true }),
    )
    document.removeEventListener("mouseup", stop)

    expect(mocks.executeCommand).toHaveBeenCalledTimes(1)
  })

  it("DIC-17: leaves the menu for a command that is disabled on the page", () => {
    mocks.commands = [
      {
        ...command,
        openMode: OPEN_MODE.PAGE_ACTION,
        pageActionOption: {
          startUrl: "https://example.com/",
          pageUrl: "https://example.com/*",
          openMode: PAGE_ACTION_OPEN_MODE.CURRENT_TAB,
          steps: [],
        },
      } as unknown as Command,
    ]
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
    expect(mocks.suppressMenu).not.toHaveBeenCalled()
  })

  it("DIC-19: does nothing on a selection made by a script, e.g. a page action", () => {
    mocks.isUserEvent = false
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })

    expect(mocks.executeCommand).not.toHaveBeenCalled()
  })

  it("DIC-21: leaves the menu for links that only the Ctrl + click can open", () => {
    mocks.commands = [
      {
        ...command,
        openMode: OPEN_MODE.LINK_POPUP,
        linkPopupOption: {
          openMode: OPEN_MODE.SIDE_PANEL,
          openModeSecondary: OPEN_MODE.TAB,
        },
      } as unknown as Command,
    ]
    mocks.urls = ["https://example.com/a", "https://example.com/b"]
    renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })
    expect(mocks.executeCommand).not.toHaveBeenCalled()
    expect(mocks.suppressMenu).not.toHaveBeenCalled()

    // The side panel can show a single link.
    mocks.urls = ["https://example.com/a"]
    mouseUp({ shiftKey: true })
    expect(mocks.executeCommand).toHaveBeenCalledTimes(1)
    expect(mocks.keepSidePanelOnClick).toHaveBeenCalledTimes(1)
  })

  it("DIC-22: keeps the side panel open only for a command that uses it", () => {
    mocks.commands = [{ ...command, openMode: OPEN_MODE.TAB } as Command]
    const { rerender } = renderHook(() => useDetectInstantCommand())
    mouseUp({ shiftKey: true })
    expect(mocks.keepSidePanelOnClick).not.toHaveBeenCalled()

    mocks.commands = [{ ...command, openMode: OPEN_MODE.SIDE_PANEL } as Command]
    rerender()
    mouseUp({ shiftKey: true })
    expect(mocks.keepSidePanelOnClick).toHaveBeenCalledTimes(1)
  })

  describe("without a modifier key", () => {
    beforeEach(() => {
      mocks.settings.instantCommand.modifierKey = NO_MODIFIER_KEY
    })

    it("DIC-09: runs the command and keeps the menu when the press selected a text", () => {
      mocks.selectionText = ""
      renderHook(() => useDetectInstantCommand())
      window.dispatchEvent(new MouseEvent("mousedown"))
      mocks.selectionText = "hello"
      mouseUp()

      expect(mocks.executeCommand).toHaveBeenCalledTimes(1)
      expect(mocks.suppressMenu).not.toHaveBeenCalled()
    })

    it("DIC-10: runs the command when the same text is selected again", () => {
      renderHook(() => useDetectInstantCommand())
      window.dispatchEvent(new MouseEvent("mousedown"))
      document.dispatchEvent(new Event("selectionchange"))
      mouseUp()

      expect(mocks.executeCommand).toHaveBeenCalledTimes(1)
    })

    it("DIC-11: does nothing on a click while a text is selected", () => {
      renderHook(() => useDetectInstantCommand())
      window.dispatchEvent(new MouseEvent("mousedown"))
      mouseUp()

      expect(mocks.executeCommand).not.toHaveBeenCalled()
    })
  })

  it("DIC-20: returns the result of the command until the selection changes", async () => {
    mocks.executeCommand.mockResolvedValue("styles")
    const { result } = renderHook(() => useDetectInstantCommand(0))
    mouseUp({ shiftKey: true })
    await waitFor(() =>
      expect(result.current.result).toMatchObject({
        content: "styles",
        position: { x: 10, y: 20 },
      }),
    )

    // The event of the same selection may arrive late.
    act(() => void document.dispatchEvent(new Event("selectionchange")))
    expect(result.current.result).not.toBeNull()

    mocks.selectionText = ""
    act(() => void document.dispatchEvent(new Event("selectionchange")))
    expect(result.current.result).toBeNull()
  })

  describe("feedback", () => {
    beforeEach(() => {
      vi.useFakeTimers()
      mocks.executeCommand.mockImplementation(async ({ changeState }) => {
        changeState(ExecState.EXECUTING)
        changeState(ExecState.SUCCESS, "Copied!")
        changeState(ExecState.NONE)
      })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it("DIC-13: tells a copy at the mouse position for a while, after a delay", () => {
      mocks.commands = [{ ...command, openMode: OPEN_MODE.COPY } as Command]
      const { result } = renderHook(() => useDetectInstantCommand())
      expect(result.current.feedback).toBeNull()

      act(() => mouseUp({ shiftKey: true }))
      act(() => vi.advanceTimersByTime(99))
      expect(result.current.feedback).toBeNull()

      act(() => vi.advanceTimersByTime(1))
      expect(result.current.feedback).toEqual({
        message: "Copied!",
        position: { x: 10, y: 20 },
      })

      act(() => vi.advanceTimersByTime(2000))
      expect(result.current.feedback).toBeNull()
    })

    it("DIC-18: does not tell the last copy again when the delay changes", () => {
      mocks.commands = [{ ...command, openMode: OPEN_MODE.COPY } as Command]
      const { result, rerender } = renderHook(
        ({ delay }) => useDetectInstantCommand(delay),
        { initialProps: { delay: 100 } },
      )
      act(() => mouseUp({ shiftKey: true }))
      act(() => vi.advanceTimersByTime(2000))

      rerender({ delay: 300 })
      act(() => vi.advanceTimersByTime(300))
      expect(result.current.feedback).toBeNull()
    })

    it("DIC-14: tells nothing for the other commands", () => {
      mocks.commands = [{ ...command, openMode: OPEN_MODE.API } as Command]
      const { result } = renderHook(() => useDetectInstantCommand())
      act(() => mouseUp({ shiftKey: true }))
      act(() => vi.advanceTimersByTime(200))

      expect(result.current.feedback).toBeNull()
    })
  })
})
