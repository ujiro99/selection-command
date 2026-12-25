import { describe, it, expect, vi, beforeEach } from "vitest"
import { OPEN_MODE, COMMAND_SOURCE_TYPE } from "@/const"
import { executeAction } from "../executor"
import { sendEvent, ANALYTICS_EVENTS } from "@/services/analytics"

vi.mock("@/services/analytics", async () => {
  const actual = await vi.importActual("@/services/analytics")
  return {
    ...actual,
    sendEvent: vi.fn(),
  }
})

describe("executeAction", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("sends command source params in analytics event", async () => {
    const execute = vi.fn().mockResolvedValue("ok")
    const actions = {
      [OPEN_MODE.TAB]: { execute },
    } as Record<string, { execute: () => Promise<string> }>

    await executeAction({
      actions,
      command: {
        id: "cmd-1",
        openMode: OPEN_MODE.TAB,
        sourceType: COMMAND_SOURCE_TYPE.HUB_COMMUNITY,
        sourceId: "hub-1",
      } as any,
      position: null,
      selectionText: "text",
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.SELECTION_COMMAND,
      expect.objectContaining({
        command_id: "cmd-1",
        source_type: COMMAND_SOURCE_TYPE.HUB_COMMUNITY,
        source_id: "hub-1",
      }),
    )
  })

  it("falls back to unknown source values when command source is missing", async () => {
    const execute = vi.fn().mockResolvedValue("ok")
    const actions = {
      [OPEN_MODE.TAB]: { execute },
    } as Record<string, { execute: () => Promise<string> }>

    await executeAction({
      actions,
      command: {
        id: "cmd-2",
        openMode: OPEN_MODE.TAB,
      } as any,
      position: null,
      selectionText: "text",
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.SELECTION_COMMAND,
      expect.objectContaining({
        command_id: "cmd-2",
        source_type: COMMAND_SOURCE_TYPE.UNKNOWN,
        source_id: undefined,
      }),
    )
  })

  it("sends the trigger in the analytics event only when it is given", async () => {
    const execute = vi.fn().mockResolvedValue("ok")
    const params = {
      actions: { [OPEN_MODE.TAB]: { execute } },
      command: { id: "cmd-1", openMode: OPEN_MODE.TAB } as any,
      position: null,
      selectionText: "text",
    }

    await executeAction({ ...params, trigger: "instant_command" })
    expect(sendEvent).toHaveBeenLastCalledWith(
      ANALYTICS_EVENTS.SELECTION_COMMAND,
      expect.objectContaining({ trigger: "instant_command" }),
    )

    await executeAction(params)
    expect(vi.mocked(sendEvent).mock.lastCall?.[1]).not.toHaveProperty(
      "trigger",
    )
  })

  it("skips analytics event when executed from the onboarding page", async () => {
    const execute = vi.fn().mockResolvedValue("ok")
    const actions = {
      [OPEN_MODE.TAB]: { execute },
    } as Record<string, { execute: () => Promise<string> }>

    await executeAction({
      actions,
      command: { id: "cmd-4", openMode: OPEN_MODE.TAB } as any,
      position: null,
      selectionText: "text",
      pageUrl: "chrome-extension://abc123/src/onboarding_page.html",
    })

    expect(sendEvent).not.toHaveBeenCalled()
  })

  it("still sends analytics event when executed from another extension page", async () => {
    const execute = vi.fn().mockResolvedValue("ok")
    const actions = {
      [OPEN_MODE.TAB]: { execute },
    } as Record<string, { execute: () => Promise<string> }>

    await executeAction({
      actions,
      command: { id: "cmd-5", openMode: OPEN_MODE.TAB } as any,
      position: null,
      selectionText: "text",
      pageUrl: "chrome-extension://abc123/src/options_page.html",
    })

    expect(sendEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.SELECTION_COMMAND,
      expect.objectContaining({ command_id: "cmd-5" }),
    )
  })

  it("dispatches an onboarding:command-executed window event", async () => {
    const execute = vi.fn().mockResolvedValue("ok")
    const actions = {
      [OPEN_MODE.TAB]: { execute },
    } as Record<string, { execute: () => Promise<string> }>
    const dispatchSpy = vi.spyOn(window, "dispatchEvent")

    await executeAction({
      actions,
      command: { id: "cmd-3", openMode: OPEN_MODE.TAB } as any,
      position: null,
      selectionText: "text",
    })

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "onboarding:command-executed",
        detail: { commandId: "cmd-3", commandType: OPEN_MODE.TAB },
      }),
    )
  })

  it("passes useSecondary to the link popup action without switching the action", async () => {
    const linkPopup = vi.fn().mockResolvedValue("ok")
    const tab = vi.fn().mockResolvedValue("ok")
    const actions = {
      [OPEN_MODE.LINK_POPUP]: { execute: linkPopup },
      [OPEN_MODE.TAB]: { execute: tab },
    } as Record<string, { execute: () => Promise<string> }>

    await executeAction({
      actions,
      command: {
        id: "cmd-4",
        openMode: OPEN_MODE.LINK_POPUP,
        linkPopupOption: {
          openMode: OPEN_MODE.POPUP,
          openModeSecondary: OPEN_MODE.TAB,
        },
      } as any,
      position: null,
      selectionText: "text",
      useSecondary: true,
    })

    expect(linkPopup).toHaveBeenCalledWith(
      expect.objectContaining({ useSecondary: true }),
    )
    expect(tab).not.toHaveBeenCalled()
  })
})
