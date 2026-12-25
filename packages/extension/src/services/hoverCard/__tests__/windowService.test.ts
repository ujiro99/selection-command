import { describe, it, expect, vi, beforeEach } from "vitest"
import type { HoverCardWindowState } from "../window"

let stored: HoverCardWindowState | null = null
let hoverStored: { windowId: number | null; commandId: string } | null = null

vi.mock("../hoverWindow", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverWindowStore: { get: vi.fn(async () => hoverStored) },
}))

vi.mock("../window", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../window")>()
  return {
    ...actual,
    HoverCardWindowStore: {
      get: vi.fn(async () => stored),
      set: vi.fn(async (s: HoverCardWindowState | null) => {
        stored = s
        return true
      }),
    },
  }
})

let commands: unknown[] = []
const updateCommands = vi.fn(async (_: unknown[]) => true)
vi.mock("@/services/settings/enhancedSettings", () => ({
  enhancedSettings: { get: async () => ({ commands }) },
}))
vi.mock("@/services/settings/settings", () => ({
  Settings: { updateCommands: (c: unknown[]) => updateCommands(c) },
}))

vi.mock("@/services/screen", () => ({
  getScreenSize: vi.fn(async () => ({
    width: 1920,
    height: 1080,
    left: 0,
    top: 0,
  })),
}))

import {
  openHoverCardWindow,
  onHoverCardWindowRemoved,
  getHoverCardWindowCommandId,
  savePictureInPictureSize,
} from "../windowService"

const props = {
  commandId: "cmd-1",
  option: { provider: "translate" as const },
  title: "Translate",
  selection: { text: "Bonjour", pageLang: "fr" },
  top: 100,
  left: 200,
}

describe("openHoverCardWindow", () => {
  beforeEach(() => {
    stored = null
    chrome.windows.get = vi.fn() as unknown as typeof chrome.windows.get
    chrome.windows.create = vi.fn(async () => ({
      id: 42,
    })) as unknown as typeof chrome.windows.create
    chrome.windows.update = vi.fn(
      async () => ({}),
    ) as unknown as typeof chrome.windows.update
    chrome.runtime.getURL = vi.fn((p: string) => `chrome-extension://id/${p}`)
  })

  it("HC-W-01: creates a popup window and stores its input and id", async () => {
    await openHoverCardWindow(props)

    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "chrome-extension://id/src/hover_card_window.html",
        type: "popup",
        top: 100,
        left: 200,
      }),
    )
    expect(stored).toEqual({
      commandId: "cmd-1",
      option: { provider: "translate" },
      title: "Translate",
      selection: { text: "Bonjour", pageLang: "fr" },
      windowId: 42,
    })
  })

  it("HC-W-02: reuses the open window, moves it to the given place and replaces its input", async () => {
    stored = { ...props, windowId: 7, selection: { text: "old" } }
    chrome.windows.get = vi.fn(async () => ({
      id: 7,
    })) as unknown as typeof chrome.windows.get

    await openHoverCardWindow(props)

    expect(chrome.windows.create).not.toHaveBeenCalled()
    expect(chrome.windows.update).toHaveBeenCalledWith(7, {
      top: 100,
      left: 200,
      focused: true,
    })
    expect(stored).toMatchObject({
      windowId: 7,
      selection: { text: "Bonjour" },
    })
  })

  it("HC-W-15: keeps the moved window within the screen by its current size", async () => {
    stored = { ...props, windowId: 7 }
    chrome.windows.get = vi.fn(async () => ({
      id: 7,
      width: 600,
      height: 500,
    })) as unknown as typeof chrome.windows.get

    await openHoverCardWindow({ ...props, top: 1000, left: 1900 })

    expect(chrome.windows.update).toHaveBeenCalledWith(7, {
      top: 1080 - 500,
      left: 1920 - 600,
      focused: true,
    })
  })

  it("HC-W-10: does not restore the window while it is in picture-in-picture", async () => {
    // The window is minimized while its content is in the PiP window.
    stored = { ...props, windowId: 7, selection: { text: "old" } }
    chrome.windows.get = vi.fn(async () => ({
      id: 7,
      state: "minimized",
    })) as unknown as typeof chrome.windows.get

    await openHoverCardWindow(props)

    expect(chrome.windows.create).not.toHaveBeenCalled()
    expect(chrome.windows.update).not.toHaveBeenCalled()
    expect(stored).toMatchObject({
      windowId: 7,
      selection: { text: "Bonjour" },
    })
  })

  it("HC-W-03: creates a new window when the stored one is gone", async () => {
    stored = { ...props, windowId: 7, selection: { text: "old" } }
    chrome.windows.get = vi.fn(async () => {
      throw new Error("No window with id: 7")
    }) as unknown as typeof chrome.windows.get

    await openHoverCardWindow(props)

    expect(chrome.windows.create).toHaveBeenCalled()
    expect(stored).toMatchObject({
      windowId: 42,
      selection: { text: "Bonjour" },
    })
  })

  it("HC-W-06: uses the default size when no size is saved", async () => {
    await openHoverCardWindow(props)

    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({ width: 420, height: 320 }),
    )
  })

  it("HC-W-07: restores the size saved in the command", async () => {
    await openHoverCardWindow({ ...props, width: 600, height: 500 })

    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({ width: 600, height: 500 }),
    )
    // The size is not part of the shared state.
    expect(stored).not.toHaveProperty("width")
    expect(stored).not.toHaveProperty("height")
  })

  it("HC-W-04: clears the state when window creation fails", async () => {
    chrome.windows.create = vi.fn(async () => {
      throw new Error("failed")
    }) as unknown as typeof chrome.windows.create

    await expect(openHoverCardWindow(props)).rejects.toThrow("failed")
    expect(stored).toBeNull()
  })
})

describe("onHoverCardWindowRemoved", () => {
  it("HC-W-05: clears the state only for the hover card window", async () => {
    stored = { ...props, windowId: 7 }

    await onHoverCardWindowRemoved(8)
    expect(stored).not.toBeNull()

    await onHoverCardWindowRemoved(7)
    expect(stored).toBeNull()
  })
})

describe("getHoverCardWindowCommandId", () => {
  it("HC-W-08: returns the command id only for the hover card window", async () => {
    stored = { ...props, windowId: 7 }

    expect(await getHoverCardWindowCommandId(7)).toBe("cmd-1")
    expect(await getHoverCardWindowCommandId(8)).toBeNull()
  })

  it("HC-W-11: returns the command id of the hover window too", async () => {
    // Its size is kept in the command, as the kept window's is.
    stored = { ...props, windowId: 7 }
    hoverStored = { windowId: 9, commandId: "cmd-2" }

    expect(await getHoverCardWindowCommandId(9)).toBe("cmd-2")
    expect(await getHoverCardWindowCommandId(7)).toBe("cmd-1")
  })

  it("HC-W-09: returns null when no window is open", async () => {
    stored = null
    hoverStored = null

    expect(await getHoverCardWindowCommandId(7)).toBeNull()
  })
})

describe("savePictureInPictureSize", () => {
  const hoverCard = {
    id: "cmd-1",
    title: "Translate",
    openMode: "hoverCard",
    hoverCardOption: { provider: "translate" },
  }

  beforeEach(() => {
    updateCommands.mockClear()
  })

  it("HC-W-12: saves the size in the command", async () => {
    commands = [hoverCard]
    await savePictureInPictureSize({
      commandId: "cmd-1",
      width: 500,
      height: 300,
    })
    expect(updateCommands).toHaveBeenCalledWith([
      { ...hoverCard, pictureInPictureOption: { width: 500, height: 300 } },
    ])
  })

  it("HC-W-13: does not write the same size again", async () => {
    commands = [
      { ...hoverCard, pictureInPictureOption: { width: 500, height: 300 } },
    ]
    await savePictureInPictureSize({
      commandId: "cmd-1",
      width: 500,
      height: 300,
    })
    expect(updateCommands).not.toHaveBeenCalled()
  })

  it("HC-W-14: ignores a command that is not a hover card", async () => {
    commands = [{ ...hoverCard, openMode: "popup" }]
    await savePictureInPictureSize({
      commandId: "cmd-1",
      width: 500,
      height: 300,
    })
    await savePictureInPictureSize({
      commandId: "cmd-2",
      width: 500,
      height: 300,
    })
    expect(updateCommands).not.toHaveBeenCalled()
  })
})
