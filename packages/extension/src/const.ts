import { OPEN_MODE } from "@shared"
export { OPEN_MODE, PAGE_ACTION_OPEN_MODE, SEARCH_OPEN_MODE } from "@shared"

export const APP_ID = "selection-command"

/**
 * Attribute that web pages can put on an element to suppress the popup menu
 * for selections made inside it, and the link preview for links and buttons
 * inside it (e.g. the interactive demo on the Hub LP).
 */
export const POPUP_DISABLED_ATTR = "data-selection-command-disabled"
export const VERSION = (
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0"
) as string

/**
 * Setting value to switch the debug log output from this module.
 * true: enables all log. | false: disables debug log.
 */
const environment = import.meta.env?.MODE ?? "development"
export const isDebug = environment === "development"
export const isE2E = environment === "e2e"

// Abstract command types for simplified command creation
export enum COMMAND_TYPE {
  SEARCH = "search",
  PAGE_ACTION = "pageAction",
  AI_PROMPT = "aiPrompt",
  COPY = "copy",
  LINK_POPUP = "linkPopup",
  GET_TEXT_STYLES = "getTextStyles",
  HOVER_CARD = "hoverCard",
  // A HOVER_CARD command with the currency provider.
  CURRENCY = "currency",
  API = "api",
  OPTION = "option",
}

export const OPEN_MODE_TYPE_MAP = {
  [OPEN_MODE.POPUP]: COMMAND_TYPE.SEARCH,
  [OPEN_MODE.WINDOW]: COMMAND_TYPE.SEARCH,
  [OPEN_MODE.TAB]: COMMAND_TYPE.SEARCH,
  [OPEN_MODE.BACKGROUND_TAB]: COMMAND_TYPE.SEARCH,
  [OPEN_MODE.SIDE_PANEL]: COMMAND_TYPE.SEARCH,
  [OPEN_MODE.API]: COMMAND_TYPE.API,
  [OPEN_MODE.PAGE_ACTION]: COMMAND_TYPE.PAGE_ACTION,
  [OPEN_MODE.AI_PROMPT]: COMMAND_TYPE.AI_PROMPT,
  [OPEN_MODE.LINK_POPUP]: COMMAND_TYPE.LINK_POPUP,
  [OPEN_MODE.COPY]: COMMAND_TYPE.COPY,
  [OPEN_MODE.GET_TEXT_STYLES]: COMMAND_TYPE.GET_TEXT_STYLES,
  [OPEN_MODE.OPTION]: COMMAND_TYPE.OPTION,
  [OPEN_MODE.ADD_PAGE_RULE]: COMMAND_TYPE.OPTION,
  [OPEN_MODE.HOVER_CARD]: COMMAND_TYPE.HOVER_CARD,
} as const satisfies Record<OPEN_MODE, COMMAND_TYPE>

// Reverse mapping: COMMAND_TYPE -> OPEN_MODE[]
export const COMMAND_TYPE_OPEN_MODES_MAP = {
  [COMMAND_TYPE.SEARCH]: [
    OPEN_MODE.POPUP,
    OPEN_MODE.WINDOW,
    OPEN_MODE.TAB,
    OPEN_MODE.BACKGROUND_TAB,
    OPEN_MODE.SIDE_PANEL,
  ],
  [COMMAND_TYPE.API]: [OPEN_MODE.API],
  [COMMAND_TYPE.PAGE_ACTION]: [OPEN_MODE.PAGE_ACTION],
  [COMMAND_TYPE.AI_PROMPT]: [OPEN_MODE.AI_PROMPT],
  [COMMAND_TYPE.LINK_POPUP]: [OPEN_MODE.LINK_POPUP],
  [COMMAND_TYPE.COPY]: [OPEN_MODE.COPY],
  [COMMAND_TYPE.GET_TEXT_STYLES]: [OPEN_MODE.GET_TEXT_STYLES],
  [COMMAND_TYPE.HOVER_CARD]: [OPEN_MODE.HOVER_CARD],
  [COMMAND_TYPE.CURRENCY]: [OPEN_MODE.HOVER_CARD],
  [COMMAND_TYPE.OPTION]: [OPEN_MODE.OPTION, OPEN_MODE.ADD_PAGE_RULE],
} as const

// Default icon for the "Link Popup" command
export const LINK_POPUP_ICON_URL =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIGNsYXNzPSJsdWNpZGUgbHVjaWRlLWV4dGVybmFsLWxpbmsgcHJldmlldy1pY29uIj48cGF0aCBkPSJNMTUgM2g2djYiLz48cGF0aCBkPSJNMTAgMTQgMjEgMyIvPjxwYXRoIGQ9Ik0xOCAxM3Y2YTIgMiAwIDAgMS0yIDJINWEyIDIgMCAwIDEtMi0yVjhhMiAyIDAgMCAxIDItMmg2Ii8+PC9zdmc+"

// Metadata for command types
export const COMMAND_TYPE_METADATA = {
  [COMMAND_TYPE.SEARCH]: {
    iconName: "Search",
    titleKey: "commandType_search_title",
    descKey: "commandType_search_desc",
  },
  [COMMAND_TYPE.PAGE_ACTION]: {
    iconName: "Play",
    titleKey: "commandType_pageAction_title",
    descKey: "commandType_pageAction_desc",
  },
  [COMMAND_TYPE.AI_PROMPT]: {
    iconName: "BotMessageSquare",
    titleKey: "commandType_aiPrompt_title",
    descKey: "commandType_aiPrompt_desc",
  },
  [COMMAND_TYPE.COPY]: {
    iconName: "Clipboard",
    titleKey: "commandType_copy_title",
    descKey: "commandType_copy_desc",
  },
  [COMMAND_TYPE.LINK_POPUP]: {
    iconName: "Link",
    titleKey: "commandType_linkPopup_title",
    descKey: "commandType_linkPopup_desc",
  },
  [COMMAND_TYPE.GET_TEXT_STYLES]: {
    iconName: "Paintbrush",
    titleKey: "commandType_getTextStyles_title",
    descKey: "commandType_getTextStyles_desc",
  },
  [COMMAND_TYPE.HOVER_CARD]: {
    iconName: "Languages",
    titleKey: "commandType_hoverCard_title",
    descKey: "commandType_hoverCard_desc",
  },
  [COMMAND_TYPE.CURRENCY]: {
    iconName: "ExchangeDollar",
    titleKey: "commandType_currency_title",
    descKey: "commandType_currency_desc",
  },
  [COMMAND_TYPE.API]: {
    iconName: "Code",
    titleKey: "commandType_api_title",
    descKey: "commandType_api_desc",
  },
  // For type safety, even if not displayed.
  [COMMAND_TYPE.OPTION]: {
    iconName: "EllipsisVertical",
    titleKey: "",
    descKey: "",
  },
} as const

// Command type groups for organized display
export const COMMAND_TYPE_GROUPS = [
  {
    titleKey: "commandGroup_webPage_title",
    types: [
      COMMAND_TYPE.SEARCH,
      COMMAND_TYPE.AI_PROMPT,
      COMMAND_TYPE.PAGE_ACTION,
    ],
  },
  {
    // Results shown on hover; translation is the first.
    titleKey: "commandGroup_hoverCard_title",
    types: [
      COMMAND_TYPE.HOVER_CARD,
      COMMAND_TYPE.CURRENCY,
      COMMAND_TYPE.GET_TEXT_STYLES,
    ],
  },
  {
    titleKey: "commandGroup_singleFunction_title",
    types: [COMMAND_TYPE.COPY, COMMAND_TYPE.LINK_POPUP],
  },
  {
    titleKey: "commandGroup_experimental_title",
    types: [COMMAND_TYPE.API],
  },
] as const

/**
 * Service worker only supports the following modes.
 * Modes that can operate without text selection.
 */
export enum OPEN_MODE_SERVICE_WORKER {
  POPUP = OPEN_MODE.POPUP,
  WINDOW = OPEN_MODE.WINDOW,
  TAB = OPEN_MODE.TAB,
  BACKGROUND_TAB = OPEN_MODE.BACKGROUND_TAB,
  API = OPEN_MODE.API,
  PAGE_ACTION = OPEN_MODE.PAGE_ACTION,
  AI_PROMPT = OPEN_MODE.AI_PROMPT,
}

export enum ExecState {
  NONE = 0,
  EXECUTING = 1,
  SUCCESS = 2,
  FAIL = 3,
}

export enum DRAG_OPEN_MODE {
  PREVIEW_POPUP = "previewPopup",
  PREVIEW_WINDOW = "previewWindow",
  PREVIEW_SIDE_PANEL = "previewSidePanel",
}

export enum SIDE {
  top = "top",
  right = "right",
  bottom = "bottom",
  left = "left",
}

export enum ALIGN {
  start = "start",
  center = "center",
  end = "end",
}

export enum STARTUP_METHOD {
  TEXT_SELECTION = "textSelection",
  KEYBOARD = "keyboard",
  LEFT_CLICK_HOLD = "leftClickHold",
  CONTEXT_MENU = "contextMenu",
}

export enum POPUP_TYPE {
  NORMAL = "normal",
  POPUP = "popup",
}

export enum WINDOW_STATE {
  NORMAL = "normal",
  MAXIMIZED = "maximized",
  FULLSCREEN = "fullscreen",
}

export enum KEYBOARD {
  SHIFT = "Shift",
  CTRL = "Control",
  ALT = "Alt",
  META = "Meta",
}

/** Modifier key of the instant command that runs without holding any key. */
export const NO_MODIFIER_KEY = "None"

/**
 * Modifier key of the instant command until the user chooses one.
 * CTRL also matches the Command key on Mac. Not SHIFT: the browser extends the
 * selection from the invisible caret on Shift + click.
 */
export const INSTANT_COMMAND_DEFAULT_KEY = KEYBOARD.CTRL

export enum MOUSE {
  LEFT = 0,
  MIDDLE = 1,
  RIGHT = 2,
}

export enum POPUP_ENABLED {
  ENABLE = "Enable",
  DISABLE = "Disable",
}

export const INHERIT = "inherit"

export enum LINK_COMMAND_ENABLED {
  INHERIT = "Inherit",
  ENABLE = "Enable",
  DISABLE = "Disable",
}

export enum LINK_COMMAND_STARTUP_METHOD {
  KEYBOARD = "keyboard",
  DRAG = "drag",
  LEFT_CLICK_HOLD = "leftClickHold",
}

export enum STYLE {
  HORIZONTAL = "horizontal",
  VERTICAL = "vertical",
}

export enum THEME {
  SYSTEM = "system",
  LIGHT = "light",
  DARK = "dark",
}

/**
 * Attribute that carries the resolved theme ("light" | "dark").
 * A dedicated name avoids colliding with a host page's own `.dark` class or
 * `data-theme` attribute.
 */
export const THEME_ATTRIBUTE = "data-sc-theme"

export enum FOLDER_STYLE {
  INHERIT = "inherit",
  HORIZONTAL = "horizontal",
  VERTICAL = "vertical",
}

export enum SPACE_ENCODING {
  PLUS = "plus",
  PERCENT = "percent",
  DASH = "dash",
  UNDERSCORE = "underscore",
}

export enum COPY_OPTION {
  DEFAULT = "default",
  TEXT = "text",
}

export enum OPTION_MSG {
  START = "start",
  START_ACK = "startAck",
  CHANGED = "changed",
  JUMP = "jump",
  FETCH_ICON_URL = "fetchIconUrl",
  RES_FETCH_ICON_URL = "resFetchIconUrl",
  KEY_INPUT = "key_input",
  MOUSE = "mouse",
  OPEN_LINK = "openLink",
}

export enum STYLE_VARIABLE {
  BACKGROUND_COLOR = "background-color",
  BORDER_COLOR = "border-color",
  FONT_SCALE = "font-scale",
  FONT_COLOR = "font-color",
  ICON_COLOR = "icon-color",
  IMAGE_SCALE = "image-scale",
  PADDING_SCALE = "padding-scale",
  POPUP_DELAY = "popup-delay",
  POPUP_DURATION = "popup-duration",
}

export enum SCREEN {
  CONTENT_SCRIPT = "ContentScript",
  OPTION = "Option",
  SERVICE_WORKER = "ServiceWorker",
  COMMAND_HUB = "CommandHub",
  COMMAND_FORM = "CommandForm",
  ONBOARDING = "Onboarding",
}

// The sections of the options page, in display order. Each is the id of the
// section element and its entry in the table of contents.
export const OPTION_SECTIONS = [
  "startupMethod",
  "commands",
  "shortcuts",
  "instantCommand",
  "linkCommand",
  "windowSettings",
  "pageRules",
  "userStyles",
  "privacy",
] as const

export type OptionSection = (typeof OPTION_SECTIONS)[number]

export const POPUP_OPTION = {
  width: 600,
  height: 700,
}

export enum PAGE_ACTION_EVENT {
  click = "click",
  doubleClick = "doubleClick",
  tripleClick = "tripleClick",
  keyboard = "keyboard",
  scroll = "scroll",
  input = "input",
  filePaste = "filePaste",
}

export enum PAGE_ACTION_CONTROL {
  start = "start",
  end = "end",
  navigate = "navigate",
}

export enum PAGE_ACTION_EXEC_STATE {
  Queue = "Queue",
  Start = "Start",
  Doing = "Doing",
  Done = "Done",
  Stop = "Stop",
  Failed = "Failed",
}

export enum SelectorType {
  css = "css",
  xpath = "xpath",
}

export enum PAGE_ACTION_CONDITION_ACTION {
  skip = "skip", // Skip the click if the condition is met
  waitUntil = "waitUntil", // Poll until the condition is met, then proceed to click
}

export enum PAGE_ACTION_CONDITION_TYPE {
  empty = "empty", // Target element is missing or has no text/value
  // Not yet used by any built-in step builder (e.g. aiPrompt.ts); kept as
  // part of the generic condition mechanism for future click conditions.
  visible = "visible", // Target element exists and is visible
  clickable = "clickable", // Target element exists and passes all clickability checks (not disabled, visible, hit-testable)
  notEmpty = "notEmpty", // Target element exists and has text/value
  hidden = "hidden", // No element matching the selector is visible
}

export const POPUP_OFFSET = 50

export const EXIT_DURATION = 100

export const ROOT_FOLDER = "RootFolder"

export const OPTION_FOLDER = "OptionFolder"

export const ICON_NOT_FOUND =
  "https://cdn4.iconfinder.com/data/icons/fluent-solid-20px-vol-6/20/ic_fluent_square_hint_20_filled-512.png"

export const HUB_URL = isDebug
  ? "http://localhost:3000"
  : "https://ujiro99.github.io/selection-command"

export const NEW_HUB_URL =
  import.meta.env?.VITE_NEW_HUB_URL ?? "https://selection-command.com"

export const NEW_HUB_SUPPORTED_LOCALES = [
  "de",
  "en",
  "es",
  "fr",
  "hi",
  "id",
  "it",
  "ja",
  "ko",
  "ms",
  "pt-PT",
  "pt-BR",
  "ru",
  "zh-CN",
] as const

export type NewHubLocale = (typeof NEW_HUB_SUPPORTED_LOCALES)[number]

/**
 * Open modes that can be shared on the Hub.
 * The others run only in this extension and are not shared, e.g. COPY,
 * GET_TEXT_STYLES and HOVER_CARD (whose result depends on on-device APIs
 * and the user's settings, such as the target language).
 */
export const NEW_HUB_SHAREABLE_OPEN_MODES: ReadonlySet<string> = new Set([
  OPEN_MODE.POPUP,
  OPEN_MODE.TAB,
  OPEN_MODE.WINDOW,
  OPEN_MODE.BACKGROUND_TAB,
  OPEN_MODE.SIDE_PANEL,
  OPEN_MODE.PAGE_ACTION,
  OPEN_MODE.AI_PROMPT,
])

export { HUB_SHARE_EXCLUDED_IDS } from "@/services/hub/excludedIds"

// When true, the ShareButton always shows regardless of the exclusion/eligibility
// checks. Used for a support-only build that migrates past default commands to
// the Hub (see .env.support).
export const IS_SUPPORT_BUILD = import.meta.env?.VITE_SUPPORT_BUILD === "true"

export const PAGE_ACTION_MAX = 12 // 10 actions + 1 start + 1 end

export const PAGE_ACTION_TIMEOUT = 5_000 // milliseconds

/** Upper bound of the wait for DOM updates to settle before each step. */
export const PAGE_ACTION_RENDER_WAIT_MAX = 1_000 // milliseconds

/** Maximum number of URLs that a Link Popup command opens at once. */
export const LINK_POPUP_MAX_URLS = 20

/** Maximum number of characters to include from HTML attachments (pageHtml/selectionHtml) before truncation (≈1MB). */
export const PAGE_HTML_MAX_CHARS = 1_000_000

export const OPTION_PAGE_PATH = "src/options_page.html"

export const ONBOARDING_PAGE_PATH = "src/onboarding_page.html"

export const COMMAND_USAGE = {
  REVIEW_THRESHOLD: 100,
  REVIEW_INTERVAL: 50,
  SETTING_KEY: {
    COMMAND_EXECUTION_COUNT: "commandExecutionCount",
    HAS_SHOWN_REVIEW_REQUEST: "hasShownReviewRequest",
  },
} as const

export enum COMMAND_SOURCE_TYPE {
  DEFAULT = "default",
  SELF_CREATED = "selfCreated",
  SELF_UPDATED = "selfUpdated",
  SELF_REINSTALL = "selfReinstall",
  HUB_COMMUNITY = "hubCommunity",
  UNKNOWN = "unknown",
}

export const COMMAND_SOURCE_ID = {
  DEFAULT: "019db873-cc03-7484-86f1-2d349389ea2b",
  SELF_CREATED: "019db8a1-4021-7ae7-8a5d-474bf132e8ff",
  SELF_UPDATED: "019de776-d3ea-76af-99fe-340ae9bab54d",
  SELF_REINSTALL: "019e1b54-bc00-7be7-afdf-6d723b2847f1",
}

export const SHORTCUT_PLACEHOLDER = "_placeholder_"

export enum SHORTCUT_NO_SELECTION_BEHAVIOR {
  DO_NOTHING = "doNothing",
  USE_CLIPBOARD = "useClipboard",
}
