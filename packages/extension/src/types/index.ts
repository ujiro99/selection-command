import type { HoverCardProviderId } from "@/services/hoverCard/providerIds"
import type { VisualSearchProviderId } from "@/services/visualSearch/providerIds"
import type {
  OPEN_MODE,
  DRAG_OPEN_MODE,
  POPUP_ENABLED,
  SIDE,
  ALIGN,
  STYLE,
  FOLDER_STYLE,
  THEME,
  KEYBOARD,
  NO_MODIFIER_KEY,
  STARTUP_METHOD,
  SPACE_ENCODING,
  STYLE_VARIABLE,
  LINK_COMMAND_ENABLED,
  LINK_COMMAND_STARTUP_METHOD,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_OPEN_MODE,
  PAGE_ACTION_EXEC_STATE,
  ExecState,
  SHORTCUT_NO_SELECTION_BEHAVIOR,
  WINDOW_STATE,
  COMMAND_SOURCE_TYPE,
} from "@/const"
import { INHERIT, SelectorType } from "@/const"
import type { PageAction } from "@/services/pageAction"

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P]
}

export type Version = `${number}.${number}.${number}`

export type Point = {
  x: number
  y: number
}

export type Command = SelectionCommand | LinkCommand

export type SelectionCommand =
  | SearchCommand
  | CopyCommand
  | ApiCommand
  | PageActionCommand
  | AiPromptCommand
  | LinkPopupCommand
  | HoverCardCommand
  | VisualSearchCommand

export type SearchCommand = {
  id: string
  title: string
  iconUrl: string
  /** When true, excludes this command's icon from being recolored by the global icon color setting. */
  excludeFromGlobalIconColor?: boolean
  /** When true, pins this command to the browser context menu independently of startupMethod. */
  showInContextMenu?: boolean
  sourceType?: COMMAND_SOURCE_TYPE
  sourceId?: string
  /** When the content shared through the Hub was last changed (ISO 8601). */
  contentUpdatedAt?: string
  /** Fingerprint of the content last received from / sent to the Hub. */
  contentHash?: string
  openMode: OPEN_MODE
  openModeSecondary?: OPEN_MODE
  searchUrl?: string
  parentFolderId?: string
  popupOption?: PopupOption
  /**
   * Size of the content in Picture-in-Picture, last set by the user. For the
   * commands that run as a hover card (see asHoverCardCommand).
   */
  pictureInPictureOption?: PopupOption
  spaceEncoding?: SPACE_ENCODING
  windowState?: WINDOW_STATE
}

export type CopyCommand = SearchCommand & {
  copyOption: CopyOption
  /** Commands saved before this option existed lack it (= true). */
  showCopiedMessage?: boolean
}

export type ApiCommand = SearchCommand & {
  fetchOptions: string
  variables: Array<CommandVariable>
}

export type PageActionCommand = SearchCommand & {
  pageActionOption: PageActionOption
}

export type AiPromptOption = {
  serviceId: string
  prompt: string
  openMode: OPEN_MODE
}

export type AiPromptCommand = SearchCommand & {
  aiPromptOption: AiPromptOption
}

export type LinkPopupOption = {
  openMode: OPEN_MODE
  // Open mode used when the menu item is clicked with Ctrl (Cmd) key.
  openModeSecondary?: OPEN_MODE
}

export type LinkPopupCommand = SearchCommand & {
  // Optional for commands created before this option was added,
  // which are opened in popups.
  linkPopupOption?: LinkPopupOption
}

/** Identifier of the feature that produces the hover card content. */
export type { HoverCardProviderId }

export type HoverCardOption = {
  provider: HoverCardProviderId
  /**
   * Language to translate into (BCP 47). Omitted or "system" follows the
   * browser's UI language.
   */
  targetLanguage?: string
  /** Look up a single word in the dictionary instead of translating it. */
  wordLookup?: boolean
  /**
   * Currency to convert into (ISO 4217), for the currency provider.
   * Omitted or "system" follows the region of the browser's UI language.
   */
  targetCurrency?: string
}

export type HoverCardCommand = SearchCommand & {
  hoverCardOption: HoverCardOption
}

/** Identifier of the backend that handles a visual search command. */
export type { VisualSearchProviderId }

export type VisualSearchOption = {
  provider: VisualSearchProviderId
  /** Output destination mode used to display the visual search result URL. */
  openMode:
    | OPEN_MODE.POPUP
    | OPEN_MODE.TAB
    | OPEN_MODE.BACKGROUND_TAB
    | OPEN_MODE.WINDOW
    | OPEN_MODE.SIDE_PANEL
}

export type VisualSearchCommand = SearchCommand & {
  visualSearchOption: VisualSearchOption
}

export type LinkCommand = Omit<SelectionCommand, "openMode"> & {
  openMode: DRAG_OPEN_MODE
}

export type PopupOption = {
  width: number
  height: number
}

export type CopyOption = "default" | "text"

// Settings for the behavior of windows/panels opened as a result of command execution
// (e.g. side panel, popup window). Not related to the selection menu itself.
type WindowOption = {
  sidePanelAutoHide: boolean
  popupAutoCloseDelay?: number
}

type LinkCommandStartupMethod = {
  method: LINK_COMMAND_STARTUP_METHOD
  threshold?: number
  keyboardParam?: KEYBOARD
  leftClickHoldParam?: number
}

type LinkCommandSettings = {
  enabled: Exclude<LINK_COMMAND_ENABLED, LINK_COMMAND_ENABLED.INHERIT>
  openMode: DRAG_OPEN_MODE
  showIndicator: boolean
  startupMethod: LinkCommandStartupMethod
  sidePanelAutoHide: boolean
}

export type CommandFolder = {
  id: string
  title: string
  iconUrl?: string
  iconSvg?: string
  /** When true, excludes this folder's icon from being recolored by the global icon color setting. */
  excludeFromGlobalIconColor?: boolean
  onlyIcon?: boolean
  parentFolderId?: string
  style?: FOLDER_STYLE
}

export type CommandVariable = {
  name: string
  value: string
}

export type UserVariable = {
  name: string
  value: string
}

export type PopupPlacement = {
  side: SIDE
  align: ALIGN
  sideOffset: number
  alignOffset: number
}

export type PopupPlacementOrInherit = PopupPlacement | typeof INHERIT

export type PageRule = {
  urlPattern: string
  popupEnabled: POPUP_ENABLED
  popupPlacement: PopupPlacementOrInherit
  linkCommandEnabled: LINK_COMMAND_ENABLED
  createdAt?: number
}

export type StyleVariable = {
  name: STYLE_VARIABLE
  value: string
}

// Settings for how the selection menu itself is triggered and displayed
// (e.g. trigger method, and whether it stays open when focus moves away
// from the menu, such as switching tabs/windows or opening the side panel).
export type StartupMethod = {
  method: STARTUP_METHOD
  keyboardParam?: KEYBOARD
  leftClickHoldParam?: number
  keepMenuOpenOnFocusChange?: boolean
}

export type UserStats = {
  commandExecutionCount: number
  hasShownReviewRequest: boolean
  hasDismissedPromptHistoryBanner: boolean
  hasShownHubShareToast: boolean
  hasShownOnboarding: boolean
}

export type ShortcutCommand = {
  id: string
  commandId: string
  noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR
}

export type ShortcutSettings = {
  shortcuts: Array<ShortcutCommand>
}

export type InstantCommandSettings = {
  enabled: boolean
  commandId?: string
  /** Unset until the user chooses (= INSTANT_COMMAND_DEFAULT_KEY). */
  modifierKey?: KEYBOARD | typeof NO_MODIFIER_KEY
}

export type UserSettings = {
  settingVersion: Version
  startupMethod: StartupMethod
  popupPlacement: PopupPlacement
  commands: Array<Command>
  linkCommand: LinkCommandSettings
  folders: Array<CommandFolder>
  pageRules: Array<PageRule>
  style: STYLE
  /** Color theme. Settings saved before this option existed lack it. */
  theme?: THEME
  /** Popup menu follows the browser zoom. Missing in older settings (= true). */
  followBrowserZoom?: boolean
  userStyles: Array<StyleVariable>
  shortcuts: ShortcutSettings
  windowOption: WindowOption
  instantCommand?: InstantCommandSettings
}

export type SettingsType = UserSettings & UserStats

/**
 * The user's choices on sending data, saved under their own storage key.
 * A choice missing from storage counts as allowed.
 */
export type PrivacySettings = {
  /**
   * Send usage data (Google Analytics events other than command executions)
   * and the install ID on the uninstall URL.
   */
  analyticsEnabled?: boolean
  /** Send command executions, which the Hub counts per command. */
  commandCountEnabled?: boolean
  /** Send error reports to Sentry. */
  errorReportEnabled?: boolean
}

export type SessionData = {
  session_id: string
  timestamp: number
}

export type HubUser = {
  id: string
  name: string
  image: string
}

export interface CommandFromHub {
  id: string
  userId: string | null
  title: string
  description: string
  releaseNote: string
  iconUrl: string | null
  targetUrl: string | null
  commandType: "search" | "pageAction" | "aiPrompt"
  commandData: Record<string, unknown>
  locale: string | null
  isPublic: boolean | null
  publishedAt: Date | null
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
}

/** What ran a command, sent as `trigger` of the selection_command event. */
export type CommandTrigger =
  "menu" | "context_menu" | "shortcut" | "instant_command"

export type ExecuteCommandParams = {
  command: Command | SelectionCommand
  position: { x: number; y: number } | null
  selectionText: string
  target?: Element | null
  useSecondary?: boolean
  /**
   * Use the clipboard text as the selected text. This is decided only once,
   * where the command is triggered (e.g. a shortcut key run without a
   * selection), so selectionText is always empty when this is true and
   * actions must not check selectionText again.
   */
  selectionFromClipboard?: boolean
  /** Capture cache ID for region-based visual search commands. */
  captureId?: string
  changeState?: (state: ExecState, message?: string) => void
  pageUrl?: string
}

/** Parameters to run a command, which the caller gives. */
export type RunCommandParams = ExecuteCommandParams & {
  /** What ran the command, for analytics. */
  trigger: CommandTrigger
}

/** Parameters each action receives. The executor fills in the defaults. */
export type ActionExecuteParams = ExecuteCommandParams & {
  selectionFromClipboard: boolean
}

export type ActionTypes = PAGE_ACTION_EVENT | PAGE_ACTION_CONTROL
export type PageActionStep = {
  id: string
  timestamp?: number
  delayMs: number
  skipRenderWait: boolean
  param: PageAction.Parameter
}

/** A recorded step, sent from the page to the service worker. */
export type RecordedPageActionStep = PageActionStep & {
  /**
   * XPaths of earlier steps that point to the element of this step. Only the
   * page can tell, so it sends them for the service worker to combine them.
   */
  sameXPaths?: string[]
}

export type PageActionOption = {
  startUrl: string
  pageUrl?: string // URL pattern for command enablement (currentTab only)
  openMode: PAGE_ACTION_OPEN_MODE
  steps: Array<PageActionStep>
  userVariables?: Array<UserVariable>
  /**
   * Clear text left in the first input before typing (e.g. an unsent prompt
   * restored by ChatGPT). Enabled unless explicitly set to false.
   */
  clearFirstInput?: boolean
}

export type PageActionRecorderOption = {
  controllerPosition: Point
}

export type PageActionRecordingData = {
  size: PopupOption
} & PageActionOption

export type PageActionContext = {
  recordingTabId?: number
  isRecording?: boolean
  isRunning?: boolean
  urlChanged?: boolean
  status?: PageActionStatus
}

export type PageActiontResult = {
  status: PAGE_ACTION_EXEC_STATE
  stepId: string
  type: PAGE_ACTION_EVENT | PAGE_ACTION_CONTROL
  label: string
  message?: string
  duration: number
}

export type PageActionStatus = {
  tabId: number
  stepId: string
  results: PageActiontResult[]
}
export type MultiTabPageActionStatus = {
  [tabId: number]: PageActionStatus
}

export type WindowType = {
  id: number
  commandId: string
  srcWindowId: number
  // Excluded from auto-close until the user turns it off or closes the window.
  keepOpen?: boolean
}

export type WindowLayer = WindowType[]

export type UrlParam = {
  searchUrl: string
  selectionText: string
  spaceEncoding?: SPACE_ENCODING
  pageUrl?: string
  /**
   * Replace the selected text in searchUrl with the clipboard text.
   * See ExecuteCommandParams.selectionFromClipboard.
   */
  selectionFromClipboard?: boolean
  /**
   * Set when page action steps reference {{Clipboard}}. The clipboard text is
   * read when opening the page and passed to the steps.
   */
  clipboardForSteps?: boolean
  /**
   * Set when selectionText is an expanded prompt (AI prompt query URL) that
   * still needs the clipboard text. The clipboard is not available when the
   * prompt is built, so the places it goes are left as `marker` and filled in
   * with the clipboard text read in the service worker.
   */
  clipboardTemplate?: {
    /**
     * Random token standing in for the clipboard text. Unlike a
     * {{Clipboard}} placeholder it can't be produced by the selected text or
     * page URL already expanded into the prompt.
     */
    marker: string
    urlToMarkdown?: boolean
  }
}

export type ShowToastParam = {
  title: string
  description: string
  action: string
}

export type Caches = {
  images: ImageCache
  aiServices?: AiServicesCache
}

export type ImageCache = {
  [id: string]: string // key: url or uuid, value: data:image/png;base64
}

/**
 * Defines selectors and configuration for a supported AI service.
 */
export type AiService = {
  id: string
  name: string
  url: string
  faviconUrl: string
  inputSelectors: string[]
  submitSelectors: string[]
  /** Selectors for the button that copies the service's generated response to the clipboard. */
  copySelectors: string[]
  selectorType: SelectorType
  /** URL template with %s placeholder for prompt injection via URL query parameter. */
  queryUrl?: string
  /** When true, the service processes the prompt automatically after navigation (no submit click needed). */
  autoSubmit?: boolean
  /**
   * With autoSubmit, selectors of an element that is shown only while the
   * service submits the prompt automatically (e.g. ChatGPT's login button:
   * it auto-submits only when logged out). Without it, the service is
   * expected to always auto-submit. Not matched means a submit click is
   * needed, so the prompt is submitted at once without waiting.
   */
  autoSubmitWhen?: string[]
  /**
   * Selectors of an element shown only while an attached file is still
   * uploading (e.g. a spinner on the attachment). The send button is already
   * enabled during the upload on some services, so the Submit click waits
   * until none of these is visible when a file has been attached.
   */
  uploadingSelectors?: string[]
  /** When true, bare URLs in the prompt are converted to Markdown link format [URL](URL) before sending via queryUrl. */
  urlToMarkdown?: boolean
}

export type AiServicesCache = {
  /** Fetch date in "YYYY-MM-DD" format for daily TTL */
  date: string
  /**
   * Extension version that normalized `services`. A cache from another
   * version may lack fields this version reads (normalizeServices drops the
   * fields it doesn't know), so it is not used.
   */
  version?: string
  services: AiService[]
}
