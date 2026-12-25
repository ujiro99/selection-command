import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react"
import { OPEN_MODE } from "@/const"
import type { HoverCardWindowState } from "@/services/hoverCard/window"

// What the service worker wrote; the stores read it.
const states = vi.hoisted(() => ({
  kept: null as HoverCardWindowState | null,
  hover: null as Record<string, unknown> | null,
}))

// Stores whose subscribers hear what the service worker writes.
const { keptStore, hoverStore } = vi.hoisted(() => {
  const fakeStore = <T,>(read: () => T | null) => {
    const listeners = new Set<(s: T | null) => void>()
    return {
      get: async () => read(),
      subscribe: (cb: (s: T | null) => void) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
      publish: (s: T | null) => listeners.forEach((cb) => cb(s)),
    }
  }
  return {
    keptStore: fakeStore(() => states.kept),
    hoverStore: fakeStore(() => states.hover),
  }
})

vi.mock("@/services/hoverCard/window", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverCardWindowStore: keptStore,
}))

vi.mock("@/services/hoverCard/hoverWindow", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HoverWindowStore: hoverStore,
}))

// This page's window.
const currentWindow = (id: number) => {
  chrome.windows.getCurrent = vi.fn(async () => ({
    id,
  })) as unknown as typeof chrome.windows.getCurrent
}

let commands: unknown[] | null = null
let userStyles: { name: string; value: string }[] | undefined
vi.mock("@/hooks/useSettings", () => ({
  useSection: () => ({ data: commands }),
  useUserSettings: () => ({ userSettings: { userStyles } }),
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

const isMac = vi.fn(() => false)
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isMac: () => isMac(),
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
    states.kept = {
      windowId: 1,
      commandId: "cmd-1",
      option: { provider: "translate", targetLanguage: "ja" },
      title: "Translate",
      selection: { text: "running", pageLang: "en" },
    }
    commands = null
    states.hover = null
    currentWindow(1)
  })

  it("HCW-01: uses the option the window was opened with until commands load", async () => {
    render(<HoverCardWindow />)
    await waitFor(() => expect(loadHoverCard).toHaveBeenCalled())
    expect(loadedOption()).toMatchObject({ provider: "translate" })
    expect(loadedOption().wordLookup).toBeUndefined()
  })

  it("HCW-16: shows the result only, without the selection", async () => {
    // e.g. opened from the context menu.
    render(<HoverCardWindow />)
    await screen.findByText("result")
    expect(loadHoverCard.mock.calls.at(-1)?.[1]).toBe("running")
    expect(screen.queryByText("running")).toBeNull()
  })

  it("HCW-02: follows the command's current option", async () => {
    commands = [command(true)]
    render(<HoverCardWindow />)
    await waitFor(() => expect(loadHoverCard).toHaveBeenCalled())
    expect(loadedOption()).toMatchObject({ wordLookup: true })
  })

  it("HCW-03: suggests the dictionary for a single word and opens the editor", async () => {
    commands = [command(false)]
    send.mockResolvedValue(true)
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

  it("HCW-21: hides the last result as soon as another command or selection comes", async () => {
    render(<HoverCardWindow />)
    await screen.findByText("result")

    const { kept } = states
    // Another command on the same selection.
    act(() =>
      keptStore.publish({
        ...kept!,
        commandId: "cmd-2",
        option: { provider: "textStyle" },
      }),
    )
    expect(screen.queryByText("result")).toBeNull()

    // Back to the first command, on another selection.
    act(() => keptStore.publish({ ...kept!, selection: { text: "walking" } }))
    expect(screen.queryByText("result")).toBeNull()
    await screen.findByText("result")
    expect(loadHoverCard.mock.calls.at(-1)?.[1]).toBe("walking")
  })

  describe("picture-in-picture", () => {
    type PipWindow = Window & { documentPictureInPicture?: unknown }
    let pipDocument: Document
    let pipClose: ReturnType<typeof vi.fn>
    let pipTarget: EventTarget
    let pipWindow: {
      document: Document
      innerWidth: number
      innerHeight: number
    }

    beforeEach(() => {
      pipDocument = document.implementation.createHTMLDocument("pip")
      const target = new EventTarget()
      pipTarget = target
      pipClose = vi.fn(() => target.dispatchEvent(new Event("pagehide")))
      pipWindow = {
        document: pipDocument,
        innerWidth: 0,
        innerHeight: 0,
        close: pipClose,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      } as typeof pipWindow
      ;(window as PipWindow).documentPictureInPicture = {
        requestWindow: vi.fn(async () => pipWindow),
      }
      chrome.windows.update = vi.fn(
        async () => ({}),
      ) as unknown as typeof chrome.windows.update
    })

    afterEach(() => {
      delete (window as PipWindow).documentPictureInPicture
    })

    it("HCW-05: hides the button when the API is missing", async () => {
      delete (window as PipWindow).documentPictureInPicture
      render(<HoverCardWindow />)
      await screen.findByText("result")
      expect(
        screen.queryByRole("button", { name: /HoverCard_pictureInPicture/ }),
      ).toBeNull()
    })

    it("HCW-06: moves the content into the PiP window and minimizes this one", async () => {
      render(<HoverCardWindow />)
      fireEvent.click(
        await screen.findByRole("button", {
          name: "HoverCard_pictureInPicture",
        }),
      )

      await waitFor(() =>
        expect(pipDocument.body.textContent).toContain("result"),
      )
      // Only the result, without the buttons.
      expect(pipDocument.body.textContent).not.toContain(
        "HoverCard_pictureInPictureExit",
      )
      expect(screen.getByText("HoverCard_pictureInPictureActive")).toBeTruthy()
      await waitFor(() =>
        expect(chrome.windows.update).toHaveBeenCalledWith(1, {
          state: "minimized",
        }),
      )
    })

    it("HCW-07: has no button to return from picture-in-picture", async () => {
      render(<HoverCardWindow />)
      fireEvent.click(
        await screen.findByRole("button", {
          name: "HoverCard_pictureInPicture",
        }),
      )
      await screen.findByText("HoverCard_pictureInPictureActive")
      // In this minimized window; HCW-06 checks the PiP window.
      expect(screen.queryAllByRole("button")).toHaveLength(0)
    })

    it("HCW-15: takes the background color of the user styles, as the menu", async () => {
      userStyles = [{ name: "background-color", value: "#336699" }]
      render(<HoverCardWindow />)
      await screen.findByText("result")
      const main = document.querySelector("main")!
      expect(main.style.getPropertyValue("--sc-background-color-h")).not.toBe(
        "",
      )
      userStyles = undefined
    })

    it("HCW-14: opens with the saved size and saves the size the user sets", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      send.mockResolvedValue(true)
      commands = [
        {
          ...command(),
          pictureInPictureOption: { width: 500, height: 280 },
        },
      ]
      render(<HoverCardWindow />)
      fireEvent.click(
        await screen.findByRole("button", {
          name: "HoverCard_pictureInPicture",
        }),
      )
      await screen.findByText("HoverCard_pictureInPictureActive")
      const api = (window as PipWindow).documentPictureInPicture as {
        requestWindow: ReturnType<typeof vi.fn>
      }
      expect(api.requestWindow).toHaveBeenCalledWith(
        expect.objectContaining({ width: 500, height: 280 }),
      )

      // The user resizes the PiP window.
      pipWindow.innerWidth = 640
      pipWindow.innerHeight = 360
      act(() => {
        pipTarget.dispatchEvent(new Event("resize"))
        pipTarget.dispatchEvent(new Event("resize"))
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600)
      })
      const saves = send.mock.calls.filter(
        ([name]) => name === "savePictureInPictureSize",
      )
      expect(saves).toEqual([
        [
          "savePictureInPictureSize",
          { commandId: "cmd-1", width: 640, height: 360 },
        ],
      ])
      vi.useRealTimers()
    })

    it("HCW-08: closes this window when the PiP window is closed", async () => {
      const close = vi.spyOn(window, "close").mockImplementation(() => {})
      render(<HoverCardWindow />)
      fireEvent.click(
        await screen.findByRole("button", {
          name: "HoverCard_pictureInPicture",
        }),
      )
      await screen.findByText("HoverCard_pictureInPictureActive")

      // The close button of the PiP window itself.
      act(() => {
        pipClose()
      })

      await waitFor(() => expect(close).toHaveBeenCalled())
      close.mockRestore()
    })
  })

  describe("hover mode", () => {
    type PipWindow = Window & { documentPictureInPicture?: unknown }

    beforeEach(() => {
      isMac.mockReturnValue(false)
      currentWindow(9)
      states.hover = {
        windowId: 9,
        commandId: "cmd-1",
        option: { provider: "translate", targetLanguage: "ja" },
        title: "Translate",
        selection: { text: "hovered", pageLang: "en" },
        ownerId: "item-1",
      }
      send.mockImplementation(async (name: string) => {
        if (name !== "promoteHoverWindow") return undefined
        // The service worker moves the window to the kept state.
        act(() => {
          keptStore.publish({ ...states.kept!, windowId: 9 })
          hoverStore.publish(null)
        })
        return true
      })
      chrome.windows.update = vi.fn(
        async () => ({}),
      ) as unknown as typeof chrome.windows.update
    })

    afterEach(() => {
      delete (window as PipWindow).documentPictureInPicture
    })

    const keep = async () =>
      fireEvent.click(
        await screen.findByRole("button", {
          name: "HoverCard_pictureInPicture",
        }),
      )

    it("HCW-20: reports the outer size during a drag and stops on unmount", async () => {
      const { unmount } = render(<HoverCardWindow />)
      await screen.findByText("result")
      send.mockClear()
      fireEvent.resize(window)
      expect(send).toHaveBeenCalledWith("hoverWindowResize", {
        windowId: 9,
        commandId: "cmd-1",
        width: window.outerWidth,
        height: window.outerHeight,
      })
      unmount()
      send.mockClear()
      fireEvent.resize(window)
      expect(send).not.toHaveBeenCalled()
    })

    it("HCW-17: closes the hover window on Escape", async () => {
      const remove = vi.fn(async () => {})
      chrome.windows.remove = remove as unknown as typeof chrome.windows.remove
      render(<HoverCardWindow />)
      await screen.findByText("result")
      fireEvent.keyDown(document, { key: "Escape" })
      expect(remove).toHaveBeenCalledWith(9)
    })

    it("HCW-09: shows the hovered item's result, without the selection", async () => {
      render(<HoverCardWindow />)
      await screen.findByText("result")
      expect(loadHoverCard.mock.calls.at(-1)?.[1]).toBe("hovered")
      expect(screen.queryByText("hovered")).toBeNull()
    })

    it("HCW-10: tells the service worker the pointer entered, once per visit", async () => {
      render(<HoverCardWindow />)
      await screen.findByText("result")
      const told = () =>
        send.mock.calls
          .filter(([name]) => name === "hoverWindowPointer")
          .map(([, p]) => p)
      fireEvent.mouseEnter(document.documentElement)
      fireEvent.mouseMove(document)
      // Leaving is told by the page with the menu, not by this window:
      // the pointer may be on the window's frame, e.g. resizing it.
      fireEvent.mouseLeave(document.documentElement)
      expect(told()).toEqual([{ target: "window", inside: true }])

      fireEvent.mouseMove(document)
      expect(told()).toHaveLength(2)
    })

    it("HCW-18: tells the service worker the pointer left on macOS", async () => {
      // The page with the menu gets no mouse events while this window has
      // the focus.
      isMac.mockReturnValue(true)
      render(<HoverCardWindow />)
      await screen.findByText("result")
      const told = () =>
        send.mock.calls
          .filter(([name]) => name === "hoverWindowPointer")
          .map(([, p]) => p)
      fireEvent.mouseEnter(document.documentElement)
      fireEvent.mouseLeave(document.documentElement, { clientY: 200 })
      expect(told()).toEqual([
        { target: "window", inside: true },
        { target: "window", inside: false },
      ])
    })

    it("HCW-19: does not tell the leave onto the title bar on macOS", async () => {
      // e.g. to move the window.
      isMac.mockReturnValue(true)
      render(<HoverCardWindow />)
      await screen.findByText("result")
      fireEvent.mouseEnter(document.documentElement)
      fireEvent.mouseLeave(document.documentElement, { clientY: -1 })
      expect(
        send.mock.calls
          .filter(([name]) => name === "hoverWindowPointer")
          .map(([, p]) => p),
      ).toEqual([{ target: "window", inside: true }])
    })

    it("HCW-11: keeps the window and moves it into picture-in-picture", async () => {
      const pipDocument = document.implementation.createHTMLDocument("pip")
      ;(window as PipWindow).documentPictureInPicture = {
        requestWindow: vi.fn(async () => ({
          document: pipDocument,
          close: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      }
      render(<HoverCardWindow />)
      await keep()

      await waitFor(() =>
        expect(pipDocument.body.textContent).toContain("result"),
      )
      expect(send).toHaveBeenCalledWith("promoteHoverWindow", { windowId: 9 })
    })

    it("HCW-12: has no button to keep on top without picture-in-picture", async () => {
      render(<HoverCardWindow />)
      await screen.findByText("result")
      expect(
        screen.queryByRole("button", { name: "HoverCard_pictureInPicture" }),
      ).toBeNull()
    })

    it("HCW-13: stays in hover mode when the service worker refuses", async () => {
      ;(window as PipWindow).documentPictureInPicture = {
        requestWindow: vi.fn(),
      }
      send.mockResolvedValue(false)
      render(<HoverCardWindow />)
      await keep()
      await waitFor(() =>
        expect(send).toHaveBeenCalledWith("promoteHoverWindow", {
          windowId: 9,
        }),
      )
      expect(
        screen.getByRole("button", { name: "HoverCard_pictureInPicture" }),
      ).toBeTruthy()
      expect(chrome.windows.update).not.toHaveBeenCalled()
    })
  })
})
