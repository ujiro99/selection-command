import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { AiPrompt } from "../aiPrompt"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { findAiService } from "@/services/aiPrompt"
import { Storage } from "@/services/storage"
import {
  APP_ID,
  OPEN_MODE,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
  PAGE_ACTION_TIMEOUT,
  SelectorType,
} from "@/const"
import { INSERT, toInsertTemplate } from "@/services/pageAction"
import { needsClipboard, toUrl } from "@/lib/url"
import type { AiService } from "@/types"

vi.mock("@/services/ipc", () => ({
  Ipc: {
    send: vi.fn(),
  },
  ServiceWorkerCommand: {
    openAndRunPageAction: "openAndRunPageAction",
    openSidePanel: "openSidePanel",
  },
}))

vi.mock("@/services/aiPrompt", () => ({
  findAiService: vi.fn(),
}))

vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
  },
  SESSION_STORAGE_KEY: {
    PA_SIDE_PANEL_PENDING: "PA_SIDE_PANEL_PENDING",
  },
}))

vi.mock("@/services/screen", () => ({
  getWindowPosition: vi.fn().mockResolvedValue({ top: 0, left: 0 }),
}))

vi.mock("@/services/i18n", () => ({
  getUILanguage: vi.fn().mockReturnValue("en"),
  t: vi.fn((key: string) => key),
}))

vi.mock("@/services/option/defaultSettings", () => ({
  PopupOption: { width: 800, height: 600 },
  resolvePopupSize: (popupOption?: { width?: number; height?: number }) => ({
    width: popupOption?.width ?? 800,
    height: popupOption?.height ?? 600,
  }),
}))

// Minimal AiService fixtures
const makeDomService = (overrides?: Partial<AiService>): AiService => ({
  id: "gemini",
  name: "Gemini",
  url: "https://gemini.google.com/app",
  faviconUrl: "",
  inputSelectors: [".ql-editor"],
  submitSelectors: ["button.send"],
  copySelectors: [],
  selectorType: "css" as any,
  ...overrides,
})

const makeQueryService = (overrides?: Partial<AiService>): AiService => ({
  id: "chatgpt",
  name: "ChatGPT",
  url: "https://chatgpt.com",
  faviconUrl: "",
  inputSelectors: ["#prompt-textarea"],
  submitSelectors: ["button#submit"],
  copySelectors: [],
  selectorType: "css" as any,
  queryUrl: "https://chatgpt.com/?prompt=%s",
  autoSubmit: false,
  ...overrides,
})

const makeAutoSubmitService = (overrides?: Partial<AiService>): AiService => ({
  id: "perplexity",
  name: "Perplexity",
  url: "https://www.perplexity.ai",
  faviconUrl: "",
  inputSelectors: ["div#ask-input"],
  submitSelectors: ["button[aria-label='Submit']"],
  copySelectors: [],
  selectorType: "css" as any,
  queryUrl: "https://www.perplexity.ai/search/new?q=%s",
  autoSubmit: true,
  urlToMarkdown: true,
  ...overrides,
})

const baseCommand = {
  id: "cmd-1",
  title: "Test",
  openMode: OPEN_MODE.AI_PROMPT,
  iconUrl: "",
  popupOption: { width: 800, height: 600 },
  aiPromptOption: {
    serviceId: "chatgpt",
    prompt: "Explain: {{SelectedText}}",
    openMode: OPEN_MODE.POPUP,
  },
}

describe("AiPrompt.execute", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe("DOM input approach (no queryUrl)", () => {
    it("AP-01: should include input and submit steps when no queryUrl", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.openAndRunPageAction,
        expect.objectContaining({
          steps: expect.arrayContaining([
            expect.objectContaining({
              param: expect.objectContaining({ type: PAGE_ACTION_EVENT.input }),
            }),
            expect.objectContaining({
              param: expect.objectContaining({ type: PAGE_ACTION_EVENT.click }),
            }),
          ]),
        }),
      )
    })

    it("AP-01f: the input step clears the previous input first", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const inputStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.input,
      )
      expect(inputStep.param.clearBefore).toBe(true)
    })

    it("AP-01e: the submit step waits for clickability with an explicit, doubled timeout", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.param.condition).toEqual({
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
        selector: "button.send",
        selectorType: SelectorType.css,
        timeout: PAGE_ACTION_TIMEOUT * 2,
      })
    })

    it("AP-01g: every step keeps the DOM-settle wait, and submit has no fixed delay", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const byType = (type: string) =>
        sentArgs.steps.find((s: any) => s.param.type === type)
      expect(byType(PAGE_ACTION_CONTROL.start).skipRenderWait).toBe(false)
      expect(byType(PAGE_ACTION_EVENT.input).skipRenderWait).toBe(false)
      const clickStep = byType(PAGE_ACTION_EVENT.click)
      expect(clickStep.skipRenderWait).toBe(false)
      expect(clickStep.delayMs).toBe(0)
    })

    it("AP-01i: submit waits for the upload indicator to go away and then for clickability when an HTML file is attached", async () => {
      vi.mocked(findAiService).mockResolvedValue(
        makeDomService({
          uploadingSelectors: [".spinner", ".chip.loading"],
        }),
      )

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
            prompt: `Summarize ${toInsertTemplate(INSERT.PAGE_HTML)}`,
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.delayMs).toBe(0)
      expect(clickStep.param.selector).toBe("button.send")
      expect(clickStep.param.condition).toEqual({
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.hidden,
        selector: ".spinner, .chip.loading",
        selectorType: SelectorType.css,
        timeout: PAGE_ACTION_TIMEOUT * 6,
      })
      expect(clickStep.param.waitClickableMs).toBe(PAGE_ACTION_TIMEOUT * 2)
    })

    it("AP-01j: submit doesn't wait for the upload indicator when no file is attached", async () => {
      vi.mocked(findAiService).mockResolvedValue(
        makeDomService({ uploadingSelectors: [".spinner"] }),
      )

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.param.condition.conditionType).toBe(
        PAGE_ACTION_CONDITION_TYPE.clickable,
      )
      expect(clickStep.param.waitClickableMs).toBeUndefined()
    })

    it("AP-01h: submit keeps the original fixed delay when an HTML file is attached to a service without an upload indicator", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
            prompt: `Summarize ${toInsertTemplate(INSERT.PAGE_HTML)}`,
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.skipRenderWait).toBe(false)
      expect(clickStep.delayMs).toBe(200)
    })

    it("AP-01i: submit waits longer after an attached HTML file in a background tab", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
            prompt: `Summarize ${toInsertTemplate(INSERT.PAGE_HTML)}`,
            openMode: OPEN_MODE.BACKGROUND_TAB,
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      // Hidden tabs run the service's timers about once a second.
      expect(clickStep.delayMs).toBe(3000)
    })

    it("AP-01b: should strip every occurrence of a repeated HTML placeholder from the input value", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
            prompt: `${toInsertTemplate(INSERT.PAGE_HTML)} and again ${toInsertTemplate(INSERT.PAGE_HTML)}`,
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.openAndRunPageAction,
        expect.objectContaining({
          steps: expect.arrayContaining([
            expect.objectContaining({
              param: expect.objectContaining({
                type: PAGE_ACTION_EVENT.input,
                value: expect.not.stringContaining(
                  toInsertTemplate(INSERT.PAGE_HTML),
                ),
              }),
            }),
          ]),
        }),
      )
    })

    it("AP-01c: should attach only PAGE_HTML and strip both HTML placeholders when the prompt contains PAGE_HTML and SELECTION_HTML", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
            prompt: `${toInsertTemplate(INSERT.PAGE_HTML)} ${toInsertTemplate(INSERT.SELECTION_HTML)}`,
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const call = vi
        .mocked(Ipc.send)
        .mock.calls.find(
          ([cmd]) => cmd === ServiceWorkerCommand.openAndRunPageAction,
        )
      const payload = call?.[1] as any
      const steps = payload.steps

      const filePasteSteps = steps.filter(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.filePaste,
      )
      expect(filePasteSteps).toHaveLength(1)
      expect(filePasteSteps[0].param.value).toBe(
        toInsertTemplate(INSERT.PAGE_HTML),
      )

      const inputStep = steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.input,
      )
      expect(inputStep.param.value).not.toContain(
        toInsertTemplate(INSERT.PAGE_HTML),
      )
      expect(inputStep.param.value).not.toContain(
        toInsertTemplate(INSERT.SELECTION_HTML),
      )

      expect(payload.pageHtml).toBeDefined()
      expect(payload.selectionHtml).toBeUndefined()
    })

    it("AP-01c-2: pageHtml should exclude the extension's own injected UI containers", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      const rootDom = document.createElement("div")
      rootDom.id = APP_ID
      document.body.appendChild(rootDom)

      const hubDom = document.createElement("div")
      hubDom.id = `${APP_ID}-hub`
      document.body.appendChild(hubDom)

      try {
        await AiPrompt.execute({
          selectionText: "hello world",
          selectionFromClipboard: false,
          command: {
            ...baseCommand,
            aiPromptOption: {
              ...baseCommand.aiPromptOption,
              serviceId: "gemini",
              prompt: toInsertTemplate(INSERT.PAGE_HTML),
            },
          } as any,
          position: { x: 100, y: 100 },
        })

        const call = vi
          .mocked(Ipc.send)
          .mock.calls.find(
            ([cmd]) => cmd === ServiceWorkerCommand.openAndRunPageAction,
          )
        const payload = call?.[1] as any

        expect(payload.pageHtml).not.toContain(`id="${APP_ID}"`)
        expect(payload.pageHtml).not.toContain(`id="${APP_ID}-hub"`)
      } finally {
        rootDom.remove()
        hubDom.remove()
      }
    })

    it("AP-01d: should still attach SELECTION_HTML when the prompt contains only SELECTION_HTML", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
            prompt: toInsertTemplate(INSERT.SELECTION_HTML),
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const call = vi
        .mocked(Ipc.send)
        .mock.calls.find(
          ([cmd]) => cmd === ServiceWorkerCommand.openAndRunPageAction,
        )
      const payload = call?.[1] as any
      const steps = payload.steps

      const filePasteSteps = steps.filter(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.filePaste,
      )
      expect(filePasteSteps).toHaveLength(1)
      expect(filePasteSteps[0].param.value).toBe(
        toInsertTemplate(INSERT.SELECTION_HTML),
      )
      expect(payload.pageHtml).toBeUndefined()
      expect(payload.selectionHtml).toBeDefined()
    })

    it("AP-02: should use service.url as searchUrl when no queryUrl", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.openAndRunPageAction,
        expect.objectContaining({
          url: expect.objectContaining({
            searchUrl: "https://gemini.google.com/app",
          }),
        }),
      )
    })
  })

  // Shortcut keys on tabs without the content script run actions in the
  // service worker, where `document` and `window` do not exist.
  describe("service worker context (no DOM)", () => {
    beforeEach(() => {
      vi.stubGlobal("document", undefined)
      vi.stubGlobal("window", undefined)
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    const getSentPayload = () => {
      const call = vi
        .mocked(Ipc.send)
        .mock.calls.find(
          ([cmd]) => cmd === ServiceWorkerCommand.openAndRunPageAction,
        )
      return call?.[1] as any
    }

    it("AP-SW-01: should run the DOM input approach without touching document", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "",
        selectionFromClipboard: true,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 100, y: 100 },
      })

      const payload = getSentPayload()
      expect(payload).toBeDefined()
      const types = payload.steps.map((s: any) => s.param.type)
      expect(types).not.toContain(PAGE_ACTION_EVENT.filePaste)
      expect(types).toContain(PAGE_ACTION_EVENT.input)
    })

    it.each([
      ["PAGE_HTML", INSERT.PAGE_HTML],
      ["SELECTION_HTML", INSERT.SELECTION_HTML],
    ])(
      "AP-SW-02: should skip the %s attachment and strip its placeholder",
      async (_, insert) => {
        vi.mocked(findAiService).mockResolvedValue(makeQueryService())

        await AiPrompt.execute({
          selectionText: "",
          selectionFromClipboard: true,
          command: {
            ...baseCommand,
            aiPromptOption: {
              ...baseCommand.aiPromptOption,
              prompt: `Summarize ${toInsertTemplate(insert)}`,
            },
          } as any,
          position: { x: 100, y: 100 },
        })

        const payload = getSentPayload()
        expect(payload).toBeDefined()
        // HTML placeholders keep the DOM input path even with a queryUrl.
        expect(payload.url.searchUrl).toBe("https://chatgpt.com")
        expect(payload.pageHtml).toBeUndefined()
        expect(payload.selectionHtml).toBeUndefined()

        const steps = payload.steps
        expect(
          steps.filter(
            (s: any) => s.param.type === PAGE_ACTION_EVENT.filePaste,
          ),
        ).toHaveLength(0)
        const inputStep = steps.find(
          (s: any) => s.param.type === PAGE_ACTION_EVENT.input,
        )
        expect(inputStep.param.value).toBe("Summarize")
      },
    )
  })

  describe("URL query input approach (with queryUrl)", () => {
    it("AP-03: should NOT include input step when queryUrl is present", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: baseCommand as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).not.toContain(PAGE_ACTION_EVENT.input)
    })

    it("AP-04: should include submit step when queryUrl is present and autoSubmit is false", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: baseCommand as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).toContain(PAGE_ACTION_EVENT.click)
    })

    it("AP-04b: the submit step waits for the prompt and then for clickability instead of a fixed delay when autoSubmit is false", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: baseCommand as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.delayMs).toBe(0)
      // First step after the page load: keeps the DOM-settle wait.
      expect(clickStep.skipRenderWait).toBe(false)
      // The submit selectors may match a button shown only while the input
      // is empty (Claude's voice mode), so the prompt is waited for first.
      expect(clickStep.param.condition).toEqual({
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.notEmpty,
        selector: "#prompt-textarea",
        selectorType: SelectorType.css,
        timeout: PAGE_ACTION_TIMEOUT * 2,
      })
      expect(clickStep.param.waitClickableMs).toBe(PAGE_ACTION_TIMEOUT * 2)
    })

    it("AP-04c: the submit step waits only for clickability when the service has no input selector", async () => {
      vi.mocked(findAiService).mockResolvedValue(
        makeQueryService({ inputSelectors: [] }),
      )

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: baseCommand as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.param.condition).toEqual({
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
        selector: "button#submit",
        selectorType: SelectorType.css,
        timeout: PAGE_ACTION_TIMEOUT * 2,
      })
      expect(clickStep.param.waitClickableMs).toBeUndefined()
    })

    it("AP-05: should include a conditional fallback submit step when autoSubmit is true", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeAutoSubmitService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "perplexity",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).not.toContain(PAGE_ACTION_EVENT.input)
      expect(stepTypes).toContain(PAGE_ACTION_EVENT.click)

      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      // The fallback click only fires when the AI service's own auto-submit
      // didn't clear the input, so it must carry a skip-if-empty condition.
      // Without autoSubmitWhen it always waits for the auto-submit, and
      // with no fixed delay.
      expect(clickStep.delayMs).toBe(0)
      expect(clickStep.param.condition).toEqual({
        actionType: PAGE_ACTION_CONDITION_ACTION.skip,
        conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
        selector: "div#ask-input",
        selectorType: SelectorType.css,
        waitMs: 1000,
        waitWhen: undefined,
      })
      expect(clickStep.param.waitClickableMs).toBe(PAGE_ACTION_TIMEOUT * 2)
    })

    it("AP-05c: the fallback waits for the auto-submit only while autoSubmitWhen matches", async () => {
      vi.mocked(findAiService).mockResolvedValue(
        makeAutoSubmitService({
          autoSubmitWhen: ["button[data-login-button]", "a.login"],
        }),
      )

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "perplexity",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const clickStep = sentArgs.steps.find(
        (s: any) => s.param.type === PAGE_ACTION_EVENT.click,
      )
      expect(clickStep.param.condition).toMatchObject({
        waitMs: 1000,
        waitWhen: "button[data-login-button], a.login",
      })
    })

    it("AP-05a: should warn and skip the fallback submit step when autoSubmit is true but inputSelectors is empty", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
      vi.mocked(findAiService).mockResolvedValue(
        makeAutoSubmitService({ inputSelectors: [] }),
      )

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "perplexity",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).not.toContain(PAGE_ACTION_EVENT.click)
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Fallback Submit step will be skipped"),
      )
      warnSpy.mockRestore()
    })

    it("AP-06: should use queryUrl as searchUrl when queryUrl is present", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: baseCommand as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.searchUrl).toBe("https://chatgpt.com/?prompt=%s")
    })

    it("AP-07: should expand {{SelectedText}} in the prompt and use as selectionText in UrlParam", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello world",
        selectionFromClipboard: false,
        command: baseCommand as any, // prompt: "Explain: {{SelectedText}}"
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.selectionText).toBe("Explain: hello world")
    })

    it("AP-08: should leave a marker for the clipboard text when prompt contains {{Clipboard}}", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            prompt: "{{Clipboard}} + {{SelectedText}}",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      // Should still use the query URL approach: no input step
      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).not.toContain(PAGE_ACTION_EVENT.input)
      expect(sentArgs.url.searchUrl).toBe("https://chatgpt.com/?prompt=%s")
      // {{SelectedText}} is expanded, {{Clipboard}} becomes a marker the
      // service worker replaces with the clipboard text
      const { marker } = sentArgs.url.clipboardTemplate
      expect(marker).not.toContain("{{")
      expect(sentArgs.url.selectionText).toBe(`${marker} + hello`)
      expect(needsClipboard(sentArgs.url)).toBe(true)
      expect(sentArgs.url.clipboardTemplate).toEqual({
        marker,
        urlToMarkdown: false,
      })
    })

    it("AP-08b: should leave a clipboard marker for {{SelectedText}} when there is no selection and selectionFromClipboard is true", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "",
        command: baseCommand as any, // prompt: "Explain: {{SelectedText}}"
        position: { x: 0, y: 0 },
        selectionFromClipboard: true,
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).not.toContain(PAGE_ACTION_EVENT.input)
      const { marker } = sentArgs.url.clipboardTemplate
      expect(sentArgs.url.selectionText).toBe(`Explain: ${marker}`)
      expect(needsClipboard(sentArgs.url)).toBe(true)
      expect(sentArgs.url.clipboardTemplate).toEqual({
        marker,
        urlToMarkdown: false,
      })
    })

    it("AP-08c: should expand the selection and not read the clipboard when selectionFromClipboard is false", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        command: baseCommand as any,
        position: { x: 0, y: 0 },
        selectionFromClipboard: false,
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.selectionText).toBe("Explain: hello")
      expect(needsClipboard(sentArgs.url)).toBe(false)
      expect(sentArgs.url.clipboardTemplate).toBeUndefined()
    })

    it("AP-08d: should not read the clipboard when selectionFromClipboard is true but the prompt has no {{SelectedText}}", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "",
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            prompt: "Summarize {{Url}}",
          },
        } as any,
        position: { x: 0, y: 0 },
        selectionFromClipboard: true,
        pageUrl: "https://example.com",
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.selectionText).toBe("Summarize https://example.com")
      expect(needsClipboard(sentArgs.url)).toBe(false)
    })

    it("AP-08e: should pass urlToMarkdown to the service worker when the clipboard is needed", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeAutoSubmitService())

      await AiPrompt.execute({
        selectionText: "",
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "perplexity",
          },
        } as any,
        position: { x: 0, y: 0 },
        selectionFromClipboard: true,
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.clipboardTemplate).toMatchObject({
        urlToMarkdown: true,
      })
    })

    it("AP-08g: should not put the clipboard text where the selected text contains {{Clipboard}}", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "see {{Clipboard}} and {{SelectedText}}",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            prompt: "{{SelectedText}} / {{Clipboard}}",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      // Resolve the URL as the service worker does after reading the clipboard.
      const url = toUrl(sentArgs.url, "secret") as string
      const prompt = decodeURIComponent(
        url.replace("https://chatgpt.com/?prompt=", "").replaceAll("+", " "),
      )
      expect(prompt).toBe("see {{Clipboard}} and {{SelectedText}} / secret")
    })
  })

  describe("DOM input approach with clipboard", () => {
    it("AP-08f: should request the clipboard when there is no selection and selectionFromClipboard is true", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeDomService())

      await AiPrompt.execute({
        selectionText: "",
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "gemini",
          },
        } as any,
        position: { x: 0, y: 0 },
        selectionFromClipboard: true,
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      const stepTypes = sentArgs.steps.map((s: any) => s.param.type)
      expect(stepTypes).toContain(PAGE_ACTION_EVENT.input)
      expect(sentArgs.url.selectionFromClipboard).toBe(true)
      expect(sentArgs.url.clipboardForSteps).toBe(false)
      expect(sentArgs.url.clipboardTemplate).toBeUndefined()
    })
  })

  describe("Side panel mode with queryUrl", () => {
    it("AP-09: should store pending action with queryUrl-based URL for side panel", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            openMode: OPEN_MODE.SIDE_PANEL,
          },
        } as any,
        position: null,
      })

      expect(Storage.set).toHaveBeenCalled()
      const storedPending = vi.mocked(Storage.set).mock.calls[0][1] as any
      // The pending URL should be the resolved query URL (with prompt embedded), not the plain service URL
      expect(storedPending.url).toMatch(/chatgpt\.com\/\?prompt=.+/)
    })

    it("AP-10: should NOT include input step in side panel pending steps when queryUrl is used", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            openMode: OPEN_MODE.SIDE_PANEL,
          },
        } as any,
        position: null,
      })

      const storedPending = vi.mocked(Storage.set).mock.calls[0][1] as any
      const stepTypes = storedPending.steps.map((s: any) => s.param.type)
      expect(stepTypes).not.toContain(PAGE_ACTION_EVENT.input)
    })

    it("AP-10b: should fall back to DOM input in side panel mode when the prompt contains {{Clipboard}}", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeQueryService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            prompt: "{{Clipboard}} + {{SelectedText}}",
            openMode: OPEN_MODE.SIDE_PANEL,
          },
        } as any,
        position: null,
      })

      // The side panel is opened before the clipboard can be read, so the
      // clipboard must be read afterwards and typed via the DOM input path.
      const storedPending = vi.mocked(Storage.set).mock.calls[0][1] as any
      const stepTypes = storedPending.steps.map((s: any) => s.param.type)
      expect(stepTypes).toContain(PAGE_ACTION_EVENT.input)
      expect(storedPending.url).toBe("https://chatgpt.com")
      expect(storedPending.clipboardForSteps).toBe(true)
      expect(storedPending.selectionFromClipboard).toBe(false)
    })
  })

  describe("URL to Markdown conversion (urlToMarkdown)", () => {
    it("AP-11: should convert bare URLs to Markdown format when urlToMarkdown is true", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeAutoSubmitService())

      await AiPrompt.execute({
        selectionText: "https://example.com/page",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "perplexity",
            prompt: "Summarize: {{SelectedText}}",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.selectionText).toBe(
        "Summarize: [https://example.com/page](https://example.com/page)",
      )
    })

    it("AP-12: should convert {{Url}} expansion to Markdown format when urlToMarkdown is true", async () => {
      vi.mocked(findAiService).mockResolvedValue(makeAutoSubmitService())

      await AiPrompt.execute({
        selectionText: "hello",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            serviceId: "perplexity",
            prompt: "Summarize {{Url}}",
          },
        } as any,
        position: { x: 0, y: 0 },
        pageUrl: "https://example.com/page",
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.selectionText).toBe(
        "Summarize [https://example.com/page](https://example.com/page)",
      )
    })

    it("AP-13: should NOT convert URLs when urlToMarkdown is false", async () => {
      vi.mocked(findAiService).mockResolvedValue(
        makeQueryService({ urlToMarkdown: false }),
      )

      await AiPrompt.execute({
        selectionText: "https://example.com/page",
        selectionFromClipboard: false,
        command: {
          ...baseCommand,
          aiPromptOption: {
            ...baseCommand.aiPromptOption,
            prompt: "Summarize: {{SelectedText}}",
          },
        } as any,
        position: { x: 0, y: 0 },
      })

      const sentArgs = vi.mocked(Ipc.send).mock.calls[0][1] as any
      expect(sentArgs.url.selectionText).toBe(
        "Summarize: https://example.com/page",
      )
    })
  })
})
