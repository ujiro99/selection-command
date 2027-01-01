import {
  OPEN_MODE,
  DRAG_OPEN_MODE,
  SEARCH_OPEN_MODE,
  COMMAND_TYPE,
  OPEN_MODE_TYPE_MAP,
  PAGE_ACTION_EVENT,
} from "@/const"
import type {
  SelectionCommand,
  LinkCommand,
  SearchCommand,
  PageActionCommand,
  AiPromptCommand,
  LinkPopupCommand,
  CopyCommand,
  ApiCommand,
  HoverCardCommand,
  VisualSearchCommand,
} from "@/types"
import { TEXT_STYLE_PROVIDER_ID } from "@/services/hoverCard/providerIds"
import { INSERT, toInsertTemplate } from "@/services/pageAction/insertSymbols"
import type { CommandInputMode } from "@/services/visualSearch/types"

const CAPTURED_IMAGE_TEMPLATE = toInsertTemplate(INSERT.CAPTURED_IMAGE)
const SELECTED_TEXT_TEMPLATE = toInsertTemplate(INSERT.SELECTED_TEXT)

type SearchOpenMode = (typeof SEARCH_OPEN_MODE)[number]

// Every command type extends SearchCommand, so the guards of each command
// type below also narrow openMode to its own modes. Otherwise a false result
// would rule out all the command types, e.g. after
// `if (isSearchCommand(cmd)) return`, cmd would no longer be considered a
// PageActionCommand.
type WithOpenMode<T, M> = T & { openMode: M }

const OpenModes: string[] = Object.values(OPEN_MODE)
const DragOpenModes: string[] = Object.values(DRAG_OPEN_MODE)

const hasOpenMode = (data: unknown): data is { openMode: unknown } =>
  data != null && typeof data === "object" && "openMode" in data

/**
 * Check if the mode is an open mode of search commands.
 */
export function isSearchOpenMode(mode: unknown): mode is SearchOpenMode {
  return SEARCH_OPEN_MODE.includes(mode as SearchOpenMode)
}

/**
 * Check if the data is a command shown in the selection menu (not a folder
 * nor a link command).
 */
export function isSelectionCommand(data: unknown): data is SelectionCommand {
  return hasOpenMode(data) && OpenModes.includes(data.openMode as string)
}

/**
 * Check if the data is a link command, which is executed by dragging a link.
 */
export function isLinkCommand(data: unknown): data is LinkCommand {
  return hasOpenMode(data) && DragOpenModes.includes(data.openMode as string)
}

export function isSearchCommand(
  data: unknown,
): data is WithOpenMode<SearchCommand, SearchOpenMode> {
  return hasOpenMode(data) && isSearchOpenMode(data.openMode)
}

export function isPageActionCommand(
  data: unknown,
): data is WithOpenMode<PageActionCommand, OPEN_MODE.PAGE_ACTION> {
  return hasOpenMode(data) && data.openMode === OPEN_MODE.PAGE_ACTION
}

export function isAiPromptCommand(
  data: unknown,
): data is WithOpenMode<AiPromptCommand, OPEN_MODE.AI_PROMPT> {
  return hasOpenMode(data) && data.openMode === OPEN_MODE.AI_PROMPT
}

export function isLinkPopupCommand(
  data: unknown,
): data is WithOpenMode<LinkPopupCommand, OPEN_MODE.LINK_POPUP> {
  return hasOpenMode(data) && data.openMode === OPEN_MODE.LINK_POPUP
}

export function isCopyCommand(
  data: unknown,
): data is WithOpenMode<CopyCommand, OPEN_MODE.COPY> {
  return hasOpenMode(data) && data.openMode === OPEN_MODE.COPY
}

export function isApiCommand(
  data: unknown,
): data is WithOpenMode<ApiCommand, OPEN_MODE.API> {
  return hasOpenMode(data) && data.openMode === OPEN_MODE.API
}

export function isHoverCardCommand(
  data: unknown,
): data is WithOpenMode<HoverCardCommand, OPEN_MODE.HOVER_CARD> {
  return (
    hasOpenMode(data) &&
    data.openMode === OPEN_MODE.HOVER_CARD &&
    "hoverCardOption" in data &&
    data.hoverCardOption != null
  )
}

export function isVisualSearchCommand(
  data: unknown,
): data is WithOpenMode<VisualSearchCommand, OPEN_MODE.VISUAL_SEARCH> {
  return (
    hasOpenMode(data) &&
    data.openMode === OPEN_MODE.VISUAL_SEARCH &&
    "visualSearchOption" in data &&
    data.visualSearchOption != null
  )
}

/**
 * Whether a Page Action command contains at least one filePaste step referencing
 * the runtime `{{CapturedImage}}` binary image placeholder.
 */
export function pageActionUsesCapturedImage(
  command: unknown,
): command is WithOpenMode<PageActionCommand, OPEN_MODE.PAGE_ACTION> {
  if (!isPageActionCommand(command)) return false
  return command.pageActionOption.steps.some(
    (step) =>
      step.param.type === PAGE_ACTION_EVENT.filePaste &&
      step.param.value.trim() === CAPTURED_IMAGE_TEMPLATE,
  )
}

/**
 * Whether a Page Action command references the `{{SelectedText}}` placeholder
 * in any input/filePaste step value.
 */
export function pageActionUsesSelectedText(command: unknown): boolean {
  if (!isPageActionCommand(command)) return false
  return command.pageActionOption.steps.some(
    (step) =>
      (step.param.type === PAGE_ACTION_EVENT.input ||
        step.param.type === PAGE_ACTION_EVENT.filePaste) &&
      step.param.value.includes(SELECTED_TEXT_TEMPLATE),
  )
}

/**
 * Whether invoking the command starts the snapshot-first region capture flow
 * (either a built-in Visual Search command or a CapturedImage Page Action).
 */
export function commandUsesRegionCapture(
  command: unknown,
): command is
  | WithOpenMode<VisualSearchCommand, OPEN_MODE.VISUAL_SEARCH>
  | WithOpenMode<PageActionCommand, OPEN_MODE.PAGE_ACTION> {
  return isVisualSearchCommand(command) || pageActionUsesCapturedImage(command)
}

/**
 * Whether a command supports the given input capability.
 * Existing commands operate on selected text ("text"); visual search and
 * CapturedImage Page Action commands operate on captured image regions ("region").
 */
export function commandSupportsInput(
  command: unknown,
  inputMode: CommandInputMode,
): boolean {
  if (inputMode === "region") {
    return commandUsesRegionCapture(command)
  }
  // Normal text-selection popup lists region-capture commands as an invocation
  // trigger so users can launch them from the popup they already know.
  return isSelectionCommand(command)
}

/** A HOVER_CARD command that converts an amount of money. */
export function isCurrencyCommand(
  data: unknown,
): data is WithOpenMode<HoverCardCommand, OPEN_MODE.HOVER_CARD> {
  return (
    isHoverCardCommand(data) && data.hoverCardOption.provider === "currency"
  )
}

/** A "Get Text Styles" command, which runs as a hover card (#629). */
export function isTextStyleCommand(
  data: unknown,
): data is WithOpenMode<SearchCommand, OPEN_MODE.GET_TEXT_STYLES> {
  return hasOpenMode(data) && data.openMode === OPEN_MODE.GET_TEXT_STYLES
}

/**
 * The command as a hover card command, or null when it does not run as one.
 * A "Get Text Styles" command keeps its own open mode in the settings and is
 * given the text style provider here, so that it needs no migration.
 * Returns a new object for such a command: memoize it where identity matters.
 */
export function asHoverCardCommand(data: unknown): HoverCardCommand | null {
  if (isHoverCardCommand(data)) return data
  if (isTextStyleCommand(data)) {
    return { ...data, hoverCardOption: { provider: TEXT_STYLE_PROVIDER_ID } }
  }
  return null
}

/**
 * The command type shown in the editor. A HOVER_CARD command is the type of
 * its provider, as the currency conversion has a type of its own.
 */
export function commandTypeOf(command: SelectionCommand): COMMAND_TYPE {
  if (isCurrencyCommand(command)) return COMMAND_TYPE.CURRENCY
  return OPEN_MODE_TYPE_MAP[command.openMode]
}
