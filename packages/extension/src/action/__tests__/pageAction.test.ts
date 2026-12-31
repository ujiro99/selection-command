import { describe, it, expect, vi, beforeEach } from "vitest"
import { OPEN_MODE, PAGE_ACTION_OPEN_MODE, PAGE_ACTION_EVENT } from "@/const"
import { PageAction } from "../pageAction"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"

vi.mock("@/services/ipc", () => ({
  Ipc: {
    send: vi.fn(),
  },
  ServiceWorkerCommand: {
    openAndRunPageAction: "openAndRunPageAction",
    openSidePanel: "openSidePanel",
  },
}))

vi.mock("@/services/storage", () => ({
  Storage: {
    set: vi.fn().mockResolvedValue(undefined),
  },
  SESSION_STORAGE_KEY: {
    PA_SIDE_PANEL_PENDING: "PA_SIDE_PANEL_PENDING",
  },
}))

vi.mock("@/services/screen", () => ({
  getWindowPosition: vi.fn().mockResolvedValue({ top: 100, left: 100 }),
}))

describe("PageAction.execute", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const baseCommand = {
    id: "pa-cmd-1",
    title: "Test Page Action",
    iconUrl: "https://example.com/icon.png",
    openMode: OPEN_MODE.PAGE_ACTION,
    pageActionOption: {
      startUrl: "https://ai.example.com",
      openMode: PAGE_ACTION_OPEN_MODE.POPUP,
      steps: [
        {
          id: "step-1",
          param: {
            type: PAGE_ACTION_EVENT.input,
            label: "Input prompt",
            selector: "#input",
            value: "{{Prompt}}",
          },
        },
      ],
      userVariables: [{ name: "Prompt", value: "Summarize: {{SelectedText}}" }],
    },
  }

  it("PA-01: sends userVariables in openAndRunPageAction payload", async () => {
    await PageAction.execute({
      command: baseCommand as any,
      selectionText: "Selected content",
      selectionFromClipboard: false,
      position: { x: 50, y: 50 },
    })

    expect(Ipc.send).toHaveBeenCalledWith(
      ServiceWorkerCommand.openAndRunPageAction,
      expect.objectContaining({
        commandId: "pa-cmd-1",
        selectedText: "Selected content",
        userVariables: [
          { name: "Prompt", value: "Summarize: {{SelectedText}}" },
        ],
        url: expect.objectContaining({
          searchUrl: "https://ai.example.com",
          selectionText: "Selected content",
          clipboardForSteps: false,
        }),
      }),
    )
  })

  it("PA-02: detects clipboard usage reached through a user variable", async () => {
    const commandWithClipboardVariable = {
      ...baseCommand,
      pageActionOption: {
        ...baseCommand.pageActionOption,
        userVariables: [
          { name: "Prompt", value: "Translate clipboard: {{Clipboard}}" },
        ],
      },
    }

    await PageAction.execute({
      command: commandWithClipboardVariable as any,
      selectionText: "",
      selectionFromClipboard: false,
      position: { x: 50, y: 50 },
    })

    expect(Ipc.send).toHaveBeenCalledWith(
      ServiceWorkerCommand.openAndRunPageAction,
      expect.objectContaining({
        url: expect.objectContaining({
          clipboardForSteps: true,
        }),
      }),
    )
  })

  it("PA-03: does not request clipboard when no step references the variable holding it", async () => {
    const commandWithoutVariableStep = {
      ...baseCommand,
      pageActionOption: {
        ...baseCommand.pageActionOption,
        steps: [
          {
            id: "step-1",
            param: {
              type: PAGE_ACTION_EVENT.input,
              label: "Input",
              selector: "#input",
              value: "{{SelectedText}}",
            },
          },
        ],
        userVariables: [
          { name: "Prompt", value: "Translate clipboard: {{Clipboard}}" },
        ],
      },
    }

    await PageAction.execute({
      command: commandWithoutVariableStep as any,
      selectionText: "hello",
      selectionFromClipboard: false,
      position: { x: 50, y: 50 },
    })

    expect(Ipc.send).toHaveBeenCalledWith(
      ServiceWorkerCommand.openAndRunPageAction,
      expect.objectContaining({
        url: expect.objectContaining({
          clipboardForSteps: false,
        }),
      }),
    )
  })

  it("PA-04: works with legacy Page Action commands without prompt field", async () => {
    const legacyCommand = {
      id: "legacy-cmd",
      title: "Legacy Page Action",
      iconUrl: "https://example.com/icon.png",
      openMode: OPEN_MODE.PAGE_ACTION,
      pageActionOption: {
        startUrl: "https://example.com",
        openMode: PAGE_ACTION_OPEN_MODE.TAB,
        steps: [
          {
            id: "step-1",
            param: {
              type: PAGE_ACTION_EVENT.input,
              label: "Direct input",
              selector: "#input",
              value: "{{SelectedText}}",
            },
          },
        ],
      },
    }

    await PageAction.execute({
      command: legacyCommand as any,
      selectionText: "sample",
      selectionFromClipboard: false,
      position: { x: 10, y: 10 },
    })

    expect(Ipc.send).toHaveBeenCalledWith(
      ServiceWorkerCommand.openAndRunPageAction,
      expect.objectContaining({
        commandId: "legacy-cmd",
        userVariables: undefined,
        url: expect.objectContaining({
          searchUrl: "https://example.com",
          selectionText: "sample",
          clipboardForSteps: false,
        }),
      }),
    )
  })

  it("PA-05: executes in side panel mode, stores pending action in session storage, and sends openSidePanel IPC", async () => {
    const sidePanelCommand = {
      ...baseCommand,
      pageActionOption: {
        ...baseCommand.pageActionOption,
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
      },
    }

    await PageAction.execute({
      command: sidePanelCommand as any,
      selectionText: "side panel content",
      selectionFromClipboard: false,
      position: { x: 50, y: 50 },
      pageUrl: "https://origin.example.com",
    })

    expect(Storage.set).toHaveBeenCalledWith(
      SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
      expect.objectContaining({
        url: "https://ai.example.com",
        steps: [
          expect.objectContaining({
            id: "step-1",
            param: expect.objectContaining({ clearBeforeIfPossible: true }),
          }),
        ],
        selectedText: "side panel content",
        srcUrl: "https://origin.example.com",
        clipboardText: "",
        clipboardForSteps: false,
        userVariables: [
          { name: "Prompt", value: "Summarize: {{SelectedText}}" },
        ],
      }),
    )

    expect(Ipc.send).toHaveBeenCalledWith(ServiceWorkerCommand.openSidePanel, {
      url: {
        searchUrl: "https://ai.example.com",
        selectionText: "side panel content",
        selectionFromClipboard: false,
        pageUrl: "https://origin.example.com",
      },
    })
    expect(Ipc.send).not.toHaveBeenCalledWith(
      ServiceWorkerCommand.openAndRunPageAction,
      expect.anything(),
    )
  })

  it("PA-06: executes in side panel mode even when position is null", async () => {
    const sidePanelCommand = {
      ...baseCommand,
      pageActionOption: {
        ...baseCommand.pageActionOption,
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
      },
    }

    await PageAction.execute({
      command: sidePanelCommand as any,
      selectionText: "context menu invocation",
      selectionFromClipboard: false,
      position: null,
    })

    expect(Storage.set).toHaveBeenCalledWith(
      SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
      expect.objectContaining({
        selectedText: "context menu invocation",
      }),
    )
    expect(Ipc.send).toHaveBeenCalledWith(ServiceWorkerCommand.openSidePanel, {
      url: {
        searchUrl: "https://ai.example.com",
        selectionText: "context menu invocation",
        selectionFromClipboard: false,
        pageUrl: "",
      },
    })
  })

  it("PA-07: executes in side panel mode and detects indirect clipboard usage", async () => {
    const sidePanelCommand = {
      ...baseCommand,
      pageActionOption: {
        ...baseCommand.pageActionOption,
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
        userVariables: [
          { name: "Prompt", value: "Translate clipboard: {{Clipboard}}" },
        ],
      },
    }

    await PageAction.execute({
      command: sidePanelCommand as any,
      selectionText: "",
      selectionFromClipboard: false,
      position: { x: 50, y: 50 },
    })

    expect(Storage.set).toHaveBeenCalledWith(
      SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
      expect.objectContaining({
        clipboardForSteps: true,
        userVariables: [
          { name: "Prompt", value: "Translate clipboard: {{Clipboard}}" },
        ],
      }),
    )
  })

  it("PA-08: executes in side panel mode without user variables (backward compatibility)", async () => {
    const sidePanelLegacyCommand = {
      ...baseCommand,
      pageActionOption: {
        startUrl: "https://ai.example.com",
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
        steps: [
          {
            id: "step-1",
            param: {
              type: PAGE_ACTION_EVENT.input,
              label: "Input",
              selector: "#input",
              value: "{{SelectedText}}",
            },
          },
        ],
      },
    }

    await PageAction.execute({
      command: sidePanelLegacyCommand as any,
      selectionText: "legacy text",
      selectionFromClipboard: false,
      position: null,
    })

    expect(Storage.set).toHaveBeenCalledWith(
      SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
      expect.objectContaining({
        url: "https://ai.example.com",
        selectedText: "legacy text",
        userVariables: undefined,
      }),
    )
    expect(Ipc.send).toHaveBeenCalledWith(ServiceWorkerCommand.openSidePanel, {
      url: expect.objectContaining({ searchUrl: "https://ai.example.com" }),
    })
  })

  describe("start URL placeholders in side panel mode", () => {
    const placeholderCommand = {
      ...baseCommand,
      pageActionOption: {
        ...baseCommand.pageActionOption,
        startUrl: "https://ai.example.com/search?q=%s&from=%pageUrl",
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
      },
    }

    it("PA-12: replaces %s and %pageUrl in the pending URL", async () => {
      await PageAction.execute({
        command: placeholderCommand as any,
        selectionText: "hello world",
        selectionFromClipboard: false,
        position: null,
        pageUrl: "https://origin.example.com/a?b=c",
      })

      expect(Storage.set).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
        expect.objectContaining({
          url:
            "https://ai.example.com/search?q=hello+world&from=" +
            encodeURIComponent("https://origin.example.com/a?b=c"),
        }),
      )
    })

    it("PA-13: sends a UrlParam to openSidePanel so the service worker replaces the placeholders", async () => {
      await PageAction.execute({
        command: placeholderCommand as any,
        selectionText: "hello world",
        selectionFromClipboard: false,
        position: null,
        pageUrl: "https://origin.example.com",
      })

      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.openSidePanel,
        {
          url: {
            searchUrl: "https://ai.example.com/search?q=%s&from=%pageUrl",
            selectionText: "hello world",
            selectionFromClipboard: false,
            pageUrl: "https://origin.example.com",
          },
        },
      )
    })

    it("PA-14: leaves the clipboard to the service worker when %s takes it", async () => {
      await PageAction.execute({
        command: placeholderCommand as any,
        selectionText: "",
        selectionFromClipboard: true,
        position: null,
        pageUrl: "https://origin.example.com",
      })

      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.openSidePanel,
        {
          url: expect.objectContaining({ selectionFromClipboard: true }),
        },
      )
      // The origin of the pending URL is still that of the start URL.
      const pending = vi.mocked(Storage.set).mock.calls[0][1] as { url: string }
      expect(new URL(pending.url).origin).toBe("https://ai.example.com")
    })

    it("PA-15: does not read the clipboard for a start URL without %s", async () => {
      await PageAction.execute({
        command: {
          ...placeholderCommand,
          pageActionOption: {
            ...placeholderCommand.pageActionOption,
            startUrl: "https://ai.example.com",
          },
        } as any,
        selectionText: "",
        selectionFromClipboard: true,
        position: null,
      })

      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.openSidePanel,
        {
          url: expect.objectContaining({ selectionFromClipboard: false }),
        },
      )
      // The pending action still takes the selected text from the clipboard.
      expect(Storage.set).toHaveBeenCalledWith(
        SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
        expect.objectContaining({ selectionFromClipboard: true }),
      )
    })
  })

  describe("clearing the first input step", () => {
    const multiInputSteps = [
      {
        id: "step-1",
        param: {
          type: PAGE_ACTION_EVENT.click,
          label: "Focus",
          selector: "#a",
        },
      },
      {
        id: "step-2",
        param: {
          type: PAGE_ACTION_EVENT.input,
          label: "First input",
          selector: "#input",
          value: "{{SelectedText}}",
        },
      },
      {
        id: "step-3",
        param: {
          type: PAGE_ACTION_EVENT.input,
          label: "Second input",
          selector: "#input",
          value: " more",
        },
      },
    ]

    const sentSteps = (): any[] => {
      const call = vi
        .mocked(Ipc.send)
        .mock.calls.find(
          ([cmd]) => cmd === ServiceWorkerCommand.openAndRunPageAction,
        )
      return (call?.[1] as any).steps
    }

    it("PA-09: enables the clear on the first input step only", async () => {
      const command = {
        ...baseCommand,
        pageActionOption: {
          ...baseCommand.pageActionOption,
          steps: multiInputSteps,
        },
      }

      await PageAction.execute({
        command: command as any,
        selectionText: "text",
        selectionFromClipboard: false,
        position: { x: 50, y: 50 },
      })

      const steps = sentSteps()
      expect(steps[0].param.clearBeforeIfPossible).toBeUndefined()
      expect(steps[1].param.clearBeforeIfPossible).toBe(true)
      expect(steps[2].param.clearBeforeIfPossible).toBeUndefined()
    })

    it("PA-10: does not mutate the stored command steps", async () => {
      const command = {
        ...baseCommand,
        pageActionOption: {
          ...baseCommand.pageActionOption,
          steps: multiInputSteps,
        },
      }

      await PageAction.execute({
        command: command as any,
        selectionText: "text",
        selectionFromClipboard: false,
        position: { x: 50, y: 50 },
      })

      expect(
        command.pageActionOption.steps.some(
          (s) => "clearBeforeIfPossible" in (s.param as object),
        ),
      ).toBe(false)
    })

    it("PA-11: does not clear when the command turns clearFirstInput off", async () => {
      const command = {
        ...baseCommand,
        pageActionOption: {
          ...baseCommand.pageActionOption,
          steps: multiInputSteps,
          clearFirstInput: false,
        },
      }

      await PageAction.execute({
        command: command as any,
        selectionText: "text",
        selectionFromClipboard: false,
        position: { x: 50, y: 50 },
      })

      expect(
        sentSteps().some((s) => s.param.clearBeforeIfPossible != null),
      ).toBe(false)
    })
  })
})
