import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { OPEN_MODE } from "@/const"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  VisualSearch,
  VISUAL_SEARCH_LOCAL_START_EVENT,
} from "../visualSearch"
import type { ActionExecuteParams, VisualSearchCommand } from "@/types"

const makeCommand = (
  openMode: VisualSearchCommand["visualSearchOption"]["openMode"],
): VisualSearchCommand => ({
  id: "vs-1",
  title: "Google Lens",
  iconUrl: "https://example.com/lens.png",
  openMode: OPEN_MODE.VISUAL_SEARCH,
  visualSearchOption: {
    provider: "googleLens",
    openMode,
  },
})

describe("VisualSearch.execute", () => {
  const sendSpy = vi.fn()
  const eventSpy = vi.fn()

  beforeEach(() => {
    sendSpy.mockReset()
    eventSpy.mockReset()
    vi.spyOn(Ipc, "send").mockImplementation(sendSpy)
    window.addEventListener(VISUAL_SEARCH_LOCAL_START_EVENT, eventSpy)
  })

  afterEach(() => {
    window.removeEventListener(VISUAL_SEARCH_LOCAL_START_EVENT, eventSpy)
    vi.restoreAllMocks()
  })

  it("pre-opens side panel synchronously before starting region selection when invoked from normal popup", async () => {
    const command = makeCommand(OPEN_MODE.SIDE_PANEL)
    await VisualSearch.execute({
      command,
      selectionText: "hello",
    } as ActionExecuteParams)

    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(sendSpy).toHaveBeenCalledWith(
      ServiceWorkerCommand.preOpenVisualSearchSidePanel,
    )
    expect(eventSpy).toHaveBeenCalledTimes(1)
    const event = eventSpy.mock.calls[0][0] as CustomEvent
    expect(event.detail.command).toEqual(command)
  })

  it("does not pre-open side panel when visual search opens in a tab", async () => {
    const command = makeCommand(OPEN_MODE.TAB)
    await VisualSearch.execute({
      command,
      selectionText: "hello",
    } as ActionExecuteParams)

    expect(sendSpy).not.toHaveBeenCalled()
    expect(eventSpy).toHaveBeenCalledTimes(1)
  })

  it("executes immediately when captureId is already present", async () => {
    const command = makeCommand(OPEN_MODE.SIDE_PANEL)
    await VisualSearch.execute({
      command,
      captureId: "cap-123",
      position: { x: 10, y: 20 },
    } as ActionExecuteParams)

    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(sendSpy).toHaveBeenCalledWith(
      ServiceWorkerCommand.executeVisualSearch,
      {
        command,
        captureId: "cap-123",
        position: { x: 10, y: 20 },
      },
    )
    expect(eventSpy).not.toHaveBeenCalled()
  })
})
