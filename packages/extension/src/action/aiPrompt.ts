import {
  Ipc,
  ServiceWorkerCommand,
  SidePanelPendingAction,
} from "@/services/ipc"
import { getWindowPosition } from "@/services/screen"
import { isValidString, generateRandomID, safeInterpolate } from "@/lib/utils"
import { isAiPromptCommand } from "@/lib/commandGuards"
import { toUrl, convertUrlsToMarkdown } from "@/lib/url"
import {
  OPEN_MODE,
  PAGE_ACTION_OPEN_MODE,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
  PAGE_ACTION_TIMEOUT,
  SelectorType,
} from "@/const"
import { resolvePopupSize } from "@/services/option/defaultSettings"
import type {
  ActionExecuteParams,
  PageActionStep,
  UrlParam,
  AiService,
  AiPromptOption,
} from "@/types"
import type { OpenAndRunProps } from "@/services/pageAction/serviceWorker"
import type { OpenSidePanelProps } from "@/services/chrome"
import { findAiService } from "@/services/aiPrompt"
import { INSERT, InsertSymbol, toInsertTemplate } from "@/services/pageAction"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { getUILanguage } from "@/services/i18n"
import { getSelectionHtml, getPageHtml } from "@/services/dom"

// Map OPEN_MODE to PAGE_ACTION_OPEN_MODE for openAndRun
const toPageActionMode = (mode: OPEN_MODE): PAGE_ACTION_OPEN_MODE => {
  switch (mode) {
    case OPEN_MODE.TAB:
      return PAGE_ACTION_OPEN_MODE.TAB
    case OPEN_MODE.BACKGROUND_TAB:
      return PAGE_ACTION_OPEN_MODE.BACKGROUND_TAB
    case OPEN_MODE.WINDOW:
      return PAGE_ACTION_OPEN_MODE.WINDOW
    default:
      return PAGE_ACTION_OPEN_MODE.POPUP
  }
}

// Builds a PageActionStep, filling in the id/skipRenderWait boilerplate that
// every step shares.
const createStep = (
  param: PageActionStep["param"],
  delayMs = 0,
): PageActionStep => ({
  id: generateRandomID(),
  delayMs,
  skipRenderWait: false,
  param,
})

// How long a Submit click waits for the button to become clickable: longer
// than other steps, since the service may still be loading.
const SUBMIT_CLICKABLE_TIMEOUT = PAGE_ACTION_TIMEOUT * 2

// A Submit click that waits for a match of `submitSelector` to become
// clickable, and clicks that match.
const createClickableSubmitStep = (
  submitSelector: string,
  delayMs = 0,
): PageActionStep =>
  createStep(
    {
      type: PAGE_ACTION_EVENT.click,
      label: "Submit",
      selector: submitSelector,
      selectorType: SelectorType.css,
      condition: {
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.clickable,
        selector: submitSelector,
        selectorType: SelectorType.css,
        timeout: SUBMIT_CLICKABLE_TIMEOUT,
      },
    },
    delayMs,
  )

// How long a Submit click waits for an attached file to finish uploading.
// A ~1MB HTML file took 1-3s on Gemini, Claude and Perplexity; this leaves
// room for a slow connection.
const UPLOAD_TIMEOUT = PAGE_ACTION_TIMEOUT * 6

// How long the Submit click waits after an attached file when the service has
// no known upload indicator. A hidden (background) tab runs the service's
// timers about once a second, so there it waits a few of those ticks instead.
const ATTACHMENT_SUBMIT_WAIT_MS = 200
const ATTACHMENT_SUBMIT_WAIT_BACKGROUND_MS = 3000

const createStartStep = (): PageActionStep =>
  createStep({
    type: PAGE_ACTION_CONTROL.start,
    label: "Start",
    mode: "aiPrompt",
  })

const createEndStep = (): PageActionStep =>
  createStep({ type: PAGE_ACTION_CONTROL.end, label: "End" })

type PromptRequirements = {
  needClipboard: boolean
  clipboardInPrompt: boolean
  selectedTextFromClipboard: boolean
  needPageHtml: boolean
  pageHtml: string | undefined
  needSelectionHtml: boolean
  selectionHtml: string | undefined
  needFilePaste: boolean
  useQueryUrl: boolean
}

// Actions also run in the service worker (e.g. a shortcut key on a tab without
// the content script), where `document` and `window` do not exist. The page
// and selection HTML can only be read in a page context.
const canReadDom = (): boolean =>
  typeof document !== "undefined" && typeof window !== "undefined"

// Determines which optional inputs (clipboard, page/selection HTML) the
// prompt needs, and whether the query-URL approach can be used at all.
const analyzePromptRequirements = (
  aiPromptOption: AiPromptOption,
  service: AiService,
  selectionFromClipboard: boolean,
): PromptRequirements => {
  const selectedTextFromClipboard =
    selectionFromClipboard &&
    aiPromptOption.prompt.includes(toInsertTemplate(INSERT.SELECTED_TEXT))

  // Checks if the prompt requires clipboard data
  const clipboardInPrompt = aiPromptOption.prompt.includes(
    toInsertTemplate(INSERT.CLIPBOARD),
  )
  const needClipboard = clipboardInPrompt || selectedTextFromClipboard

  // Detect HTML placeholders that require file-paste upload instead of text embedding.
  // File paste cannot be used with queryUrl mode (URL length limit), so these force
  // the DOM input path.
  // In the service worker the HTML can't be read, so the placeholders are
  // still detected (to keep the DOM input path and strip them from the
  // prompt), but no HTML is attached.
  const domAvailable = canReadDom()
  const needPageHtml = aiPromptOption.prompt.includes(
    toInsertTemplate(INSERT.PAGE_HTML),
  )
  const pageHtml = needPageHtml && domAvailable ? getPageHtml() : undefined

  // Only one HTML attachment is allowed per execution; PAGE_HTML takes
  // priority over SELECTION_HTML when the prompt contains both.
  const needSelectionHtml =
    !needPageHtml &&
    aiPromptOption.prompt.includes(toInsertTemplate(INSERT.SELECTION_HTML))
  const selectionHtml =
    needSelectionHtml && domAvailable ? getSelectionHtml() : undefined

  const needFilePaste = needPageHtml || needSelectionHtml
  if (needFilePaste && !domAvailable) {
    console.warn(
      "[AiPrompt] HTML placeholders are ignored: the page HTML can't be read outside a page context.",
    )
  }

  // Use URL query input when the service supports it and no file-paste content
  // is needed, since HTML content can't be embedded in a URL safely.
  // Clipboard content is resolved into the URL by the service worker after it reads
  // the clipboard, except in side panel mode: the side panel must be opened
  // directly from the user gesture, before the clipboard can be read, so there
  // the DOM input path (which reads the clipboard afterwards) is used instead.
  const useQueryUrl =
    isValidString(service.queryUrl) &&
    !needFilePaste &&
    !(needClipboard && aiPromptOption.openMode === OPEN_MODE.SIDE_PANEL)

  return {
    needClipboard,
    clipboardInPrompt,
    selectedTextFromClipboard,
    needPageHtml,
    pageHtml,
    needSelectionHtml,
    selectionHtml,
    needFilePaste,
    useQueryUrl,
  }
}

// How long the fallback Submit waits for the service's own auto-submit to
// empty the input. Measured on ChatGPT (logged out), the auto-submit finished
// up to ~200ms after the Start step; this leaves a wide margin over that.
const AUTO_SUBMIT_WAIT_MS = 1000

// Builds the (optional) Submit step for the query-URL approach. When
// autoSubmit is true a fallback click is still added in case the service
// fails to auto-process the prompt after navigation.
const buildQueryUrlSubmitStep = (
  service: AiService,
  submitSelector: string,
  inputSelector: string,
): PageActionStep[] => {
  if (!service.autoSubmit && submitSelector.length === 0) {
    console.warn(
      `[AiPrompt] queryUrl mode: submitSelectors is empty for "${service.id}" but autoSubmit is false. Submit step will be skipped.`,
    )
  }

  // When autoSubmit is true (e.g. ChatGPT, Perplexity) the service is
  // expected to process the prompt automatically after navigation. But it
  // may not (ChatGPT only auto-submits while logged out, and it can also
  // fail while re-validating the session), leaving the prompt unsent in the
  // input. So add a Submit click that is skipped once the input is empty:
  // the service has sent the prompt, and the submit button may now be a stop
  // button. It waits up to AUTO_SUBMIT_WAIT_MS for that. With autoSubmitWhen
  // it does so only once autoSubmitWhen matches; while it doesn't, an empty
  // input means the prompt is not filled in yet, so it waits for the prompt
  // and then clicks at once.
  if (
    service.autoSubmit &&
    submitSelector.length > 0 &&
    inputSelector.length > 0
  ) {
    console.debug(
      `[AiPrompt] queryUrl mode: autoSubmit is true for "${service.id}". Adding fallback Submit step.`,
    )
    const autoSubmitWhen = (service.autoSubmitWhen ?? []).join(", ")
    return [
      createStep({
        type: PAGE_ACTION_EVENT.click,
        label: "Submit (fallback)",
        selector: submitSelector,
        selectorType: SelectorType.css,
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.skip,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: inputSelector,
          selectorType: SelectorType.css,
          waitMs: AUTO_SUBMIT_WAIT_MS,
          waitWhen: autoSubmitWhen.length > 0 ? autoSubmitWhen : undefined,
        },
        waitClickableMs: SUBMIT_CLICKABLE_TIMEOUT,
      }),
    ]
  }

  // This is the first step after the page loaded, so it keeps the DOM-settle
  // wait. Instead of a fixed delay it waits for the service to fill in the
  // prompt from the URL, then for a submit button to become clickable. The
  // input is waited for first, as the submit selectors may also match a
  // button shown only while the input is empty (e.g. Claude's voice mode).
  if (!service.autoSubmit && submitSelector.length > 0) {
    if (inputSelector.length === 0) {
      return [createClickableSubmitStep(submitSelector)]
    }
    return [
      createStep({
        type: PAGE_ACTION_EVENT.click,
        label: "Submit",
        selector: submitSelector,
        selectorType: SelectorType.css,
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
          conditionType: PAGE_ACTION_CONDITION_TYPE.notEmpty,
          selector: inputSelector,
          selectorType: SelectorType.css,
          timeout: SUBMIT_CLICKABLE_TIMEOUT,
        },
        waitClickableMs: SUBMIT_CLICKABLE_TIMEOUT,
      }),
    ]
  }

  if (service.autoSubmit) {
    console.warn(
      `[AiPrompt] queryUrl mode: autoSubmit is true for "${service.id}" but submitSelectors or inputSelectors is empty. Fallback Submit step will be skipped.`,
    )
  }
  return []
}

// Query URL approach: pre-expand the prompt and navigate to the service's query URL.
const buildQueryUrlSteps = (
  service: AiService,
  aiPromptOption: AiPromptOption,
  selectionText: string,
  pageUrl: string | undefined,
  needClipboard: boolean,
  selectedTextFromClipboard: boolean,
): { steps: PageActionStep[]; urlParam: UrlParam; serviceUrl: string } => {
  // Expand the prompt template in a single pass. The clipboard text is not
  // available in the content script context, so INSERT.CLIPBOARD (and
  // INSERT.SELECTED_TEXT when it falls back to the clipboard) expand to a
  // random marker, which the service worker replaces with the clipboard text
  // in toUrl(). A marker is used instead of leaving the placeholders as they
  // are, so that "{{Clipboard}}" written in the selected text or the page URL
  // is not replaced with the clipboard text.
  const clipboardMarker = `\u0000clipboard-${generateRandomID()}\u0000`
  const variables: Record<string, string> = {
    [InsertSymbol[INSERT.URL]]: pageUrl ?? "",
    [InsertSymbol[INSERT.LANG]]: getUILanguage(),
    [InsertSymbol[INSERT.SELECTED_TEXT]]: selectedTextFromClipboard
      ? clipboardMarker
      : selectionText,
  }
  if (needClipboard) {
    variables[InsertSymbol[INSERT.CLIPBOARD]] = clipboardMarker
  }
  const expandedPrompt = safeInterpolate(aiPromptOption.prompt, variables)

  const finalPrompt = service.urlToMarkdown
    ? convertUrlsToMarkdown(expandedPrompt)
    : expandedPrompt

  const urlParam: UrlParam = {
    searchUrl: service.queryUrl!,
    selectionText: finalPrompt,
    clipboardTemplate: needClipboard
      ? {
          marker: clipboardMarker,
          urlToMarkdown: service.urlToMarkdown ?? false,
        }
      : undefined,
  }
  // Resolve the final URL for cases that require a plain string (e.g. side panel).
  const serviceUrl = toUrl(urlParam) as string

  const submitSelector = service.submitSelectors.join(", ")
  const inputSelector = service.inputSelectors.join(", ")
  const submitStep = buildQueryUrlSubmitStep(
    service,
    submitSelector,
    inputSelector,
  )

  const steps: PageActionStep[] = [
    createStartStep(),
    ...submitStep,
    createEndStep(),
  ]

  return { steps, urlParam, serviceUrl }
}

// When HTML placeholders are present, build filePaste steps that upload the
// HTML as a text file attachment before typing the prompt.
const buildFilePasteSteps = (
  inputSelector: string,
  needPageHtml: boolean,
  needSelectionHtml: boolean,
): PageActionStep[] => {
  if (!needPageHtml && !needSelectionHtml) return []
  if (!canReadDom()) return []

  const pageTitle =
    document.title
      .replace(/[<>:"/\\|?*]/g, "")
      .replace(/\p{Cc}/gu, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 64) || "page"

  const filePasteSteps: PageActionStep[] = []
  if (needPageHtml) {
    filePasteSteps.push(
      createStep(
        {
          type: PAGE_ACTION_EVENT.filePaste,
          label: "Paste page HTML",
          selector: inputSelector,
          selectorType: SelectorType.css,
          value: toInsertTemplate(INSERT.PAGE_HTML),
          fileName: `${pageTitle}.html`,
          fileType: "text/html",
        },
        200,
      ),
    )
  }
  if (needSelectionHtml) {
    filePasteSteps.push(
      createStep(
        {
          type: PAGE_ACTION_EVENT.filePaste,
          label: "Paste selection HTML",
          selector: inputSelector,
          selectorType: SelectorType.css,
          value: toInsertTemplate(INSERT.SELECTION_HTML),
          fileName: `${pageTitle}.html`,
          fileType: "text/html",
        },
        200,
      ),
    )
  }
  return filePasteSteps
}

// Builds the Submit step that follows typing the prompt. It has no fixed
// delay: the DOM-settle wait before the step ends shortly after the page has
// re-rendered for the typed prompt (e.g. Gemini's mic button turning into the
// send button), and the clickable condition then waits for the button itself.
const buildDomInputSubmitStep = (
  submitSelector: string,
  fileAttached: boolean,
  uploadingSelectors: string[] | undefined,
  openMode: PAGE_ACTION_OPEN_MODE,
): PageActionStep => {
  if (!fileAttached) return createClickableSubmitStep(submitSelector)
  if (!uploadingSelectors?.length) {
    // Without a known upload indicator, give an attached file a little more
    // time as a best effort.
    return createClickableSubmitStep(
      submitSelector,
      openMode === PAGE_ACTION_OPEN_MODE.BACKGROUND_TAB
        ? ATTACHMENT_SUBMIT_WAIT_BACKGROUND_MS
        : ATTACHMENT_SUBMIT_WAIT_MS,
    )
  }
  // The send button may be enabled while the file is still uploading. The
  // indicator shows as soon as the file is pasted, well before this step.
  return createStep({
    type: PAGE_ACTION_EVENT.click,
    label: "Submit",
    selector: submitSelector,
    selectorType: SelectorType.css,
    condition: {
      actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
      conditionType: PAGE_ACTION_CONDITION_TYPE.hidden,
      selector: uploadingSelectors.join(", "),
      selectorType: SelectorType.css,
      timeout: UPLOAD_TIMEOUT,
    },
    waitClickableMs: SUBMIT_CLICKABLE_TIMEOUT,
  })
}

// DOM input approach: type the prompt into the service's input element.
const buildDomInputSteps = (
  service: AiService,
  aiPromptOption: AiPromptOption,
  selectionText: string,
  clipboardInPrompt: boolean,
  selectedTextFromClipboard: boolean,
  needPageHtml: boolean,
  needSelectionHtml: boolean,
  needFilePaste: boolean,
  openMode: PAGE_ACTION_OPEN_MODE,
): { steps: PageActionStep[]; urlParam: UrlParam; serviceUrl: string } => {
  const inputSelector = service.inputSelectors.join(", ")
  const submitSelector = service.submitSelectors.join(", ")

  const serviceUrl = service.url
  const urlParam: UrlParam = {
    searchUrl: service.url,
    selectionText,
    selectionFromClipboard: selectedTextFromClipboard,
    clipboardForSteps: clipboardInPrompt,
  }

  // When HTML placeholders are present, build filePaste steps that upload
  // the HTML as a text file attachment before typing the prompt.
  // The placeholders are stripped from the input step value so the AI
  // receives the file as an attachment and the remaining text as the prompt.
  const filePasteSteps = buildFilePasteSteps(
    inputSelector,
    needPageHtml,
    needSelectionHtml,
  )

  // Remove the HTML placeholders from the prompt value.
  const promptValue = needFilePaste
    ? aiPromptOption.prompt
        .replaceAll(toInsertTemplate(INSERT.PAGE_HTML), "")
        .replaceAll(toInsertTemplate(INSERT.SELECTION_HTML), "")
        .trim()
    : aiPromptOption.prompt

  const steps: PageActionStep[] = [
    createStartStep(),
    ...filePasteSteps,
    createStep(
      {
        type: PAGE_ACTION_EVENT.input,
        label: "Input prompt",
        selector: inputSelector,
        selectorType: SelectorType.css,
        value: promptValue,
        // Some services restore an unsent prompt from the previous session.
        clearBefore: true,
      },
      200,
    ),
    buildDomInputSubmitStep(
      submitSelector,
      // Outside a page context no file is attached even when the prompt has
      // an HTML placeholder, hence filePasteSteps.
      filePasteSteps.length > 0,
      service.uploadingSelectors,
      openMode,
    ),
    createEndStep(),
  ]

  return { steps, urlParam, serviceUrl }
}

// Handles side panel mode: stores pending steps in session storage, then opens
// the side panel. The service worker onConnect handler will pick up the pending
// steps when the side panel content script establishes a port connection.
// Clipboard reading is deferred to the service worker context to avoid
// browser security restrictions on navigator.clipboard in content scripts.
const runSidePanelAction = async (params: {
  serviceUrl: string
  steps: PageActionStep[]
  selectionText: string
  pageUrl: string | undefined
  clipboardInPrompt: boolean
  selectedTextFromClipboard: boolean
  pageHtml: string | undefined
  selectionHtml: string | undefined
}): Promise<void> => {
  const {
    serviceUrl,
    steps,
    selectionText,
    pageUrl,
    clipboardInPrompt,
    selectedTextFromClipboard,
    pageHtml,
    selectionHtml,
  } = params

  const pending: SidePanelPendingAction = {
    url: serviceUrl,
    steps,
    selectedText: selectionText,
    srcUrl: pageUrl ?? "",
    clipboardText: "",
    // Always false with the query URL approach: see analyzePromptRequirements.
    selectionFromClipboard: selectedTextFromClipboard,
    clipboardForSteps: clipboardInPrompt,
    pageHtml,
    selectionHtml,
  }
  try {
    await Storage.set<SidePanelPendingAction>(
      SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING,
      pending,
    )
  } catch (e) {
    console.error("Failed to store pending side panel action:", e)
    return
  }
  Ipc.send<OpenSidePanelProps>(ServiceWorkerCommand.openSidePanel, {
    url: serviceUrl,
  })
}

// Resolves the effective open mode, swapping TAB/WINDOW when the secondary
// action (e.g. modifier-key click) is used.
const resolveOpenMode = (
  baseOpenMode: OPEN_MODE,
  useSecondary: boolean | undefined,
): PAGE_ACTION_OPEN_MODE => {
  const baseMode = toPageActionMode(baseOpenMode)
  if (!useSecondary) return baseMode
  if (baseMode === PAGE_ACTION_OPEN_MODE.TAB) {
    return PAGE_ACTION_OPEN_MODE.WINDOW
  }
  return PAGE_ACTION_OPEN_MODE.TAB
}

export const AiPrompt = {
  async execute({
    selectionText,
    command,
    position,
    useSecondary,
    selectionFromClipboard,
    pageUrl,
  }: ActionExecuteParams) {
    if (!isAiPromptCommand(command)) {
      console.error("command is not for AiPrompt.")
      return
    }

    const aiPromptOption = command.aiPromptOption
    const service = await findAiService(aiPromptOption.serviceId)

    if (!service) {
      console.error(`AI service not found: ${aiPromptOption.serviceId}`)
      return
    }

    if (!isValidString(service.url)) {
      console.error("AI service URL is not valid.")
      return
    }

    const {
      needClipboard,
      clipboardInPrompt,
      selectedTextFromClipboard,
      needPageHtml,
      pageHtml,
      needSelectionHtml,
      selectionHtml,
      needFilePaste,
      useQueryUrl,
    } = analyzePromptRequirements(
      aiPromptOption,
      service,
      selectionFromClipboard,
    )

    const openMode = resolveOpenMode(aiPromptOption.openMode, useSecondary)
    const { steps, urlParam, serviceUrl } = useQueryUrl
      ? buildQueryUrlSteps(
          service,
          aiPromptOption,
          selectionText,
          pageUrl,
          needClipboard,
          selectedTextFromClipboard,
        )
      : buildDomInputSteps(
          service,
          aiPromptOption,
          selectionText,
          clipboardInPrompt,
          selectedTextFromClipboard,
          needPageHtml,
          needSelectionHtml,
          needFilePaste,
          openMode,
        )

    // Handle side panel mode: store pending steps in session storage, then open
    // the side panel. The service worker onConnect handler will pick up the pending
    // steps when the side panel content script establishes a port connection.
    if (aiPromptOption.openMode === OPEN_MODE.SIDE_PANEL) {
      await runSidePanelAction({
        serviceUrl,
        steps,
        selectionText,
        pageUrl,
        clipboardInPrompt,
        selectedTextFromClipboard,
        pageHtml,
        selectionHtml,
      })
      return
    }

    // position is required for non-SIDE_PANEL modes (e.g. popup placement)
    if (position === null) {
      console.error("position is null.")
      return
    }

    const windowPosition = await getWindowPosition()

    Ipc.send<OpenAndRunProps>(ServiceWorkerCommand.openAndRunPageAction, {
      commandId: command.id,
      url: urlParam,
      steps,
      top: Math.floor(windowPosition.top + position.y),
      left: Math.floor(windowPosition.left + position.x),
      ...resolvePopupSize(command.popupOption),
      selectedText: selectionText,
      srcUrl: pageUrl ?? "",
      openMode,
      pageHtml,
      selectionHtml,
    })
  },
}
