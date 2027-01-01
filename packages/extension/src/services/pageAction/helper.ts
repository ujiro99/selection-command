import { t } from "@/services/i18n"
import {
  INSERT,
  InsertSymbol,
  PageAction,
  toInsertTemplate,
} from "@/services/pageAction"
import {
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_TIMEOUT as TIMEOUT,
  SelectorType,
} from "@/const"
import { pollUntil, type PollOptions } from "./elementWait"
import { queryElement } from "./queryElement"
import type { ActionReturn } from "./pageActionTypes"
import { getKeyLabel } from "@/services/pageAction/listener"

import { safeInterpolate } from "@/lib/utils"
import { getUILanguage } from "@/services/i18n"
import type { PageActionStep, UserVariable } from "@/types"

export const LocaleKey = "PageAction_InputMenu_mark_"

/** Counts the total occurrences of HTML attachment placeholders (PageHtml + SelectionHtml) in a prompt. */
export const countHtmlAttachments = (prompt: string): number => {
  const count = (needle: string) => prompt.split(needle).length - 1
  return (
    count(toInsertTemplate(INSERT.PAGE_HTML)) +
    count(toInsertTemplate(INSERT.SELECTION_HTML))
  )
}

/**
 * Matches a single `{{...}}` placeholder. The inner name is captured as-is
 * because readable labels contain spaces, unlike the `\w+` names that
 * `safeInterpolate` resolves at runtime.
 */
const PLACEHOLDER_PATTERN = /\{\{([^{}]*)\}\}/g

/**
 * Rewrites the name inside each `{{...}}` placeholder using the given map.
 * Only a whole placeholder name is looked up, so a user variable whose name
 * merely contains a built-in symbol (e.g. `Language`, `MyUrl`) is left alone.
 */
function convPlaceholderNames(
  value: string | null | undefined,
  names: Record<string, string>,
): string {
  return (value ?? "").replace(PLACEHOLDER_PATTERN, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(names, name)
      ? `{{${names[name]}}}`
      : match,
  )
}

export function convReadableKeysToSymbols(value?: string | null): string {
  return convPlaceholderNames(value, {
    [t(LocaleKey + INSERT.SELECTED_TEXT)]: InsertSymbol[INSERT.SELECTED_TEXT],
    [t(LocaleKey + INSERT.URL)]: InsertSymbol[INSERT.URL],
    [t(LocaleKey + INSERT.CLIPBOARD)]: InsertSymbol[INSERT.CLIPBOARD],
    [t(LocaleKey + INSERT.LANG)]: InsertSymbol[INSERT.LANG],
    [t(LocaleKey + INSERT.PAGE_HTML)]: InsertSymbol[INSERT.PAGE_HTML],
    [t(LocaleKey + INSERT.SELECTION_HTML)]: InsertSymbol[INSERT.SELECTION_HTML],
    [t(LocaleKey + INSERT.CAPTURED_IMAGE)]: InsertSymbol[INSERT.CAPTURED_IMAGE],
  })
}

export function convSymbolsToReadableKeys(value?: string | null): string {
  return convPlaceholderNames(value, {
    [InsertSymbol[INSERT.SELECTED_TEXT]]: t(LocaleKey + INSERT.SELECTED_TEXT),
    [InsertSymbol[INSERT.URL]]: t(LocaleKey + INSERT.URL),
    [InsertSymbol[INSERT.CLIPBOARD]]: t(LocaleKey + INSERT.CLIPBOARD),
    [InsertSymbol[INSERT.LANG]]: t(LocaleKey + INSERT.LANG),
    [InsertSymbol[INSERT.PAGE_HTML]]: t(LocaleKey + INSERT.PAGE_HTML),
    [InsertSymbol[INSERT.SELECTION_HTML]]: t(LocaleKey + INSERT.SELECTION_HTML),
    [InsertSymbol[INSERT.CAPTURED_IMAGE]]: t(LocaleKey + INSERT.CAPTURED_IMAGE),
  })
}

export type ResolveActionVariablesParams = {
  value: string
  selectedText?: string
  srcUrl?: string
  clipboardText?: string
  userVariables?: Array<UserVariable>
}

/**
 * Builds the built-in variables available to every Page Action template.
 */
const buildBuiltinVariables = (params: {
  selectedText: string
  srcUrl: string
  clipboardText: string
}): Record<string, string> => ({
  [InsertSymbol[INSERT.SELECTED_TEXT]]: params.selectedText,
  [InsertSymbol[INSERT.URL]]: params.srcUrl,
  [InsertSymbol[INSERT.CLIPBOARD]]: params.clipboardText,
  [InsertSymbol[INSERT.LANG]]: getUILanguage(),
})

/**
 * Resolves user variables in definition order. Each value may reference the
 * built-in variables and any user variable defined before it; a reference to a
 * later or unknown variable is left as a literal placeholder. Interpolating
 * each value exactly once keeps resolution non-recursive and always terminating.
 */
export function resolveUserVariables(
  builtinVariables: Record<string, string>,
  userVariables?: Array<UserVariable>,
): Record<string, string> {
  const resolved = { ...builtinVariables }
  for (const variable of userVariables ?? []) {
    resolved[variable.name] = safeInterpolate(variable.value, resolved)
  }
  return resolved
}

/**
 * Checks whether a template contains the given placeholder, following
 * references into user variables. A step that uses `{{MyVar}}` needs the
 * clipboard when `MyVar`'s own value uses `{{Clipboard}}`, so the caller can
 * decide up front whether reading the clipboard is necessary. References
 * inside each user variable follow the same definition-order rules as
 * `resolveUserVariables`: only variables defined before it are available.
 */
export function templateReferencesInsert(
  value: string,
  insert: INSERT,
  userVariables?: Array<UserVariable>,
): boolean {
  if (value.includes(toInsertTemplate(insert))) return true

  const referencesByName = new Map<string, boolean>()
  for (const variable of userVariables ?? []) {
    const referencesInsert =
      variable.value.includes(toInsertTemplate(insert)) ||
      Array.from(referencesByName).some(
        ([name, references]) =>
          references && variable.value.includes(`{{${name}}}`),
      )
    referencesByName.set(variable.name, referencesInsert)
  }

  return Array.from(referencesByName).some(
    ([name, references]) => references && value.includes(`{{${name}}}`),
  )
}

/**
 * Checks whether a template contains a `{{name}}` placeholder for the given
 * user variable. Used by the editor to warn before a rename or a removal
 * leaves those references unresolved.
 */
export function templateReferencesVariable(
  value: string,
  name: string,
): boolean {
  if (!name) return false
  return value.includes(`{{${name}}}`)
}

/**
 * Resolves the template placeholders of a Page Action input step value.
 */
export function resolveActionVariables(
  params: ResolveActionVariablesParams,
): string {
  const {
    value,
    selectedText = "",
    srcUrl = "",
    clipboardText = "",
    userVariables,
  } = params

  const variables = resolveUserVariables(
    buildBuiltinVariables({ selectedText, srcUrl, clipboardText }),
    userVariables,
  )

  return safeInterpolate(value, variables)
}

/**
 * Returns the step with a best-effort clear of leftover text enabled, when it
 * is an input step; other steps are returned as-is.
 */
export const withClearBeforeIfPossible = (
  step: PageActionStep,
): PageActionStep => {
  if (step.param.type !== PAGE_ACTION_EVENT.input) return step
  return { ...step, param: { ...step.param, clearBeforeIfPossible: true } }
}

/**
 * Returns the steps with a best-effort clear enabled on the first input step
 * only. Some services (e.g. ChatGPT) restore an unsent input from the previous
 * session, so the first input must start from an empty field. Later input
 * steps are left as-is, since they may build on what earlier steps entered.
 * When the first input turns out to be a select or date input, the runner
 * moves the clear to the next input step.
 */
export const withClearBeforeFirstInput = (
  steps: PageActionStep[],
): PageActionStep[] => {
  const index = steps.findIndex(
    (step) => step.param.type === PAGE_ACTION_EVENT.input,
  )
  if (index < 0) return steps
  return steps.map((step, i) =>
    i === index ? withClearBeforeIfPossible(step) : step,
  )
}

const IMAGE_DATA_URL_PREFIX = /^data:(image\/[a-z0-9.+-]+);base64,/i

/**
 * Decode a base64 image data URL into raw bytes for synthetic File creation.
 */
export function decodeImageDataUrl(dataUrl: string): Uint8Array {
  const match = IMAGE_DATA_URL_PREFIX.exec(dataUrl)
  if (!match) {
    throw new Error("Expected a base64-encoded image data URL.")
  }
  const base64 = dataUrl.slice(match[0].length)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

// Builds the file a filePaste step attaches: either the explicit runtime
// captured image (`{{CapturedImage}}`) or text with HTML placeholders expanded.
export function createPasteFile(param: PageAction.FilePasteExec): File {
  const capturedPlaceholder = `{{${InsertSymbol[INSERT.CAPTURED_IMAGE]}}}`
  if (param.value.trim() === capturedPlaceholder && param.capturedImage) {
    const bytes = decodeImageDataUrl(param.capturedImage.dataUrl)
    return new File([bytes], param.capturedImage.fileName, {
      type: param.capturedImage.fileType,
    })
  }
  const { pageHtml, selectionHtml, fileName, fileType } = param
  const content = safeInterpolate(param.value, {
    [InsertSymbol[INSERT.PAGE_HTML]]: pageHtml ?? "",
    [InsertSymbol[INSERT.SELECTION_HTML]]: selectionHtml ?? "",
  })
  return new File([content], fileName, { type: fileType })
}

/**
 * Pastes the file into the element as an attachment, via a synthetic paste
 * event. This doesn't depend on the tab being visible or focused.
 * @returns Whether an editor took the paste: it cancels the event then.
 */
export function pasteFileInto(element: HTMLElement, file: File): boolean {
  const dt = new DataTransfer()
  dt.items.add(file)
  element.focus()
  return !element.dispatchEvent(
    new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    }),
  )
}

// Whether a file input's `accept` list allows the file.
function acceptsFile(input: HTMLInputElement, file: File): boolean {
  const accept = input.accept.trim()
  if (accept === "") return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.split(",").some((entry) => {
    const token = entry.trim().toLowerCase()
    if (token.startsWith(".")) return name.endsWith(token)
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
    return token === type
  })
}

// Finds the file input that belongs to the element: the closest one in the
// DOM tree, e.g. the composer's attach button next to the prompt input.
function findFileInput(
  element: HTMLElement,
  file: File,
): HTMLInputElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const input = Array.from(
      node.querySelectorAll<HTMLInputElement>("input[type='file']"),
    ).find((i) => !i.disabled && acceptsFile(i, file))
    if (input) return input
  }
  return null
}

// Attaches the file through a file input, as if the user had picked it.
function attachFileInto(input: HTMLInputElement, file: File): void {
  const dt = new DataTransfer()
  dt.items.add(file)
  input.files = dt.files
  input.dispatchEvent(new Event("input", { bubbles: true }))
  input.dispatchEvent(new Event("change", { bubbles: true }))
}

/**
 * Drops the file onto the element via synthetic DragEvent("drop") as a
 * fallback for dropzones that do not expose an adjacent input[type="file"].
 */
export function dropFileInto(element: HTMLElement, file: File): boolean {
  if (typeof DragEvent === "undefined") return false
  const dt = new DataTransfer()
  dt.items.add(file)
  return !element.dispatchEvent(
    new DragEvent("drop", {
      dataTransfer: dt,
      bubbles: true,
      cancelable: true,
    }),
  )
}

/**
 * Attempts a single immediate file attachment pass (paste -> adjacent file
 * input -> drop) without polling. Used by the recorder to test a target with
 * a dummy PNG and unlock post-upload UI steps.
 */
export function tryAttachFileNow(
  element: HTMLElement,
  file: File,
): "paste" | "fileInput" | "drop" | null {
  if (pasteFileInto(element, file)) return "paste"
  const input = findFileInput(element, file)
  if (input != null) {
    attachFileInto(input, file)
    return "fileInput"
  }
  if (dropFileInto(element, file)) return "drop"
  return null
}

// How long a filePaste step pastes in vain before it attaches the file
// through a file input instead: half of the step's wait, leaving the other
// half for an input that shows up late.
export const PASTE_FALLBACK_MS = TIMEOUT / 2

/**
 * Runs a filePaste step, shared by the foreground and background tab
 * dispatchers with their own polling strategy.
 * The paste may be lost: the input element may be in the DOM before the
 * page's editor listens for a paste (e.g. a page rendered on the server), and
 * an editor in a tab that has never been shown may not take a paste at all
 * (e.g. Claude). An editor that takes the paste cancels the event (checked on
 * ChatGPT, Gemini, Claude and Perplexity), so paste again on every tick until
 * it does. Once that fails for PASTE_FALLBACK_MS, attach the file through the
 * page's file input instead, or fall back to a synthetic drop event.
 */
export async function runFilePaste(
  param: PageAction.FilePasteExec,
  poll?: PollOptions,
): ActionReturn {
  const { selector, selectorType, label } = param
  const file = createPasteFile(param)
  let foundAt: number | null = null
  const attached = await pollUntil(
    () => {
      const element = queryElement(selector, selectorType)
      if (element == null) return null
      foundAt ??= Date.now()
      if (pasteFileInto(element, file)) return true
      if (Date.now() - foundAt < PASTE_FALLBACK_MS) return null
      const input = findFileInput(element, file)
      if (input != null) {
        attachFileInto(input, file)
        return true
      }
      if (dropFileInto(element, file)) return true
      return null
    },
    TIMEOUT,
    poll,
  )
  if (attached) return [true]
  if (foundAt == null) {
    console.warn(`Element not found for: ${selector}`)
    return [false, `Element not found: ${label}`]
  }
  return [false, `Paste not accepted: ${label}`]
}

export function isPasteKeyboardParam(
  param: PageAction.Parameter,
): param is PageAction.Keyboard {
  return (
    param.type === PAGE_ACTION_EVENT.keyboard &&
    (param.ctrlKey || param.metaKey) &&
    param.key.toLowerCase() === "v"
  )
}

export function getFilePasteTargetSelector(
  param: PageAction.Parameter,
): { selector: string; selectorType: SelectorType } | null {
  if (isPasteKeyboardParam(param)) {
    return param.targetSelector.trim() !== ""
      ? { selector: param.targetSelector, selectorType: param.selectorType }
      : null
  }
  if (param.type === PAGE_ACTION_EVENT.input) {
    return param.selector.trim() !== ""
      ? { selector: param.selector, selectorType: param.selectorType }
      : null
  }
  return null
}

export function createFilePasteParam(
  selector: string,
  source: INSERT.CAPTURED_IMAGE | INSERT.PAGE_HTML | INSERT.SELECTION_HTML,
  label: string,
  selectorType: SelectorType = SelectorType.css,
): PageAction.FilePaste {
  const isImage = source === INSERT.CAPTURED_IMAGE
  return {
    type: PAGE_ACTION_EVENT.filePaste,
    label: label.trim() || "File paste",
    selector,
    selectorType,
    value: toInsertTemplate(source),
    fileName: isImage ? "capture.png" : "page.html",
    fileType: isImage ? "image/png" : "text/html",
  }
}

export function buildFilePasteParam(
  param: PageAction.Parameter,
  value: string,
  labelOverride?: string,
): PageAction.FilePaste | null {
  const target = getFilePasteTargetSelector(param)
  if (!target) return null
  const label = (labelOverride ?? param.label).trim() || "File paste"
  return {
    type: PAGE_ACTION_EVENT.filePaste,
    label,
    selector: target.selector,
    selectorType: target.selectorType,
    value,
    fileName: "capture.png",
    fileType: "image/png",
  }
}

export const paramToStr = (param: PageAction.Parameter): string => {
  switch (param.type) {
    case PAGE_ACTION_CONTROL.start:
    case PAGE_ACTION_CONTROL.end:
    case PAGE_ACTION_CONTROL.navigate:
    case PAGE_ACTION_EVENT.click:
    case PAGE_ACTION_EVENT.doubleClick:
    case PAGE_ACTION_EVENT.tripleClick:
      return param.label
    case PAGE_ACTION_EVENT.input:
      return param.value
    case PAGE_ACTION_EVENT.filePaste:
      return param.value
    case PAGE_ACTION_EVENT.keyboard:
      return getKeyLabel(param)
    case PAGE_ACTION_EVENT.scroll:
      return `x: ${param.x}, y: ${param.y}`
  }
}
