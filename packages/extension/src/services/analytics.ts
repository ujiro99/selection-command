import {
  Storage,
  STORAGE_KEY,
  LOCAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
} from "./storage"
import {
  isDebug,
  isE2E,
  APP_ID,
  VERSION,
  SCREEN,
  OPEN_MODE,
  OPEN_MODE_TYPE_MAP,
  COMMAND_TYPE,
} from "@/const"
import { SessionData, HubUser, PrivacySettings } from "@/types"
import { isAllowedIn, type PrivacySettingKey } from "./analyticsSetting"

const GA_ENDPOINT = "https://www.google-analytics.com/mp/collect"
const GA_DEBUG_ENDPOINT = "https://www.google-analytics.com/debug/mp/collect"
const MEASUREMENT_ID = import.meta.env.VITE_MEASUREMENT_ID
const API_SECRET = import.meta.env.VITE_API_SECRET
const DEFAULT_ENGAGEMENT_TIME_IN_MSEC = 100
const SESSION_EXPIRATION_IN_MIN = 30

// Disable analytics in CI environments or e2e builds
const IS_CI =
  typeof process !== "undefined" && process.env && process.env.CI === "true"
const DISABLE_ANALYTICS = IS_CI || isE2E
// Events are only logged, not sent, when analytics is disabled or the build
// has no GA credentials.
const SENDING_DISABLED = DISABLE_ANALYTICS || !MEASUREMENT_ID || !API_SECRET

const logEvent = (name: AnalyticsEventName, params: unknown, screen: SCREEN) =>
  console.debug(`[analytics] sendEvent: ${name}`, params, screen)

export const ANALYTICS_EVENTS = {
  INSTALLED: "installed",
  OPTION_SCREEN_OPENED: "option_screen_opened",
  HUB_SCREEN_OPENED: "hub_screen_opened",
  // Sent when a user is sent from the extension to the Hub. `event_label`
  // identifies the route (see HUB_LINK_ROUTE).
  HUB_LINK_CLICK: "hub_link_click",
  COMMAND_CREATE_SEARCH: "command_create_search",
  COMMAND_CREATE_AIPROMPT: "command_create_aiprompt",
  COMMAND_CREATE_OTHER: "command_create_other",
  HUB_ADD_SEARCH: "hub_add_search",
  HUB_ADD_AIPROMPT: "hub_add_aiprompt",
  HUB_ADD_OTHER: "hub_add_other",
  // Kept as a single event (not split by search/aiprompt/other) to stay
  // compatible with the execution-count aggregation on the Selection
  // Command Hub side, which still reads the unsplit "selection_command"
  // event name.
  SELECTION_COMMAND: "selection_command",
  LINK_COMMAND: "link_command",
  FOLDER_CREATE: "folder_create",
  PAGE_RULE_CREATE: "page_rule_create",
  SHORTCUT: "shortcut",
  SHOW_HELP: "show_help",
  SHOW_REVIEW_URL: "show_review_url",
  OPEN_DIALOG: "open_dialog",
  COMMAND_EDIT: "command_edit",
  COMMAND_REMOVE: "command_remove",
  COMMAND_SHARE: "command_share",
  // Onboarding events, used to track user progress through the onboarding flow.
  ONBOARDING_START: "onboarding_start",
  ONBOARDING_SKIP: "onboarding_skip",
  ONBOARDING_TEXT_SELECTION: "onboarding_text_selection",
  ONBOARDING_COMMAND_EXECUTE: "onboarding_command_execute",
  ONBOARDING_VALUE_REACHED: "onboarding_value_reached",
  ONBOARDING_COMPLETE: "onboarding_complete",
  // Funnel checkpoints between onboarding_start and the first text
  // selection, separating users who leave during the welcome overlay from
  // those who leave on the step itself, and those who never touch the
  // sample text from those who try and fail to select it (#573).
  ONBOARDING_WELCOME_DONE: "onboarding_welcome_done",
  ONBOARDING_TARGET_INTERACT: "onboarding_target_interact",
  // Sent when the onboarding page is left before the flow is completed or
  // skipped, with how long the current step was on screen, so users who
  // looked at a step without acting can be told apart from those who left
  // right away (#635).
  ONBOARDING_LEAVE: "onboarding_leave",
  // Diagnostics for the menu's icon color lookup in the service worker, which
  // the menu waits for before it renders (#482). Sent only when the lookup
  // fails or is slow, at most once per page, to keep the volume low.
  ICON_COLOR_RESOLVE_FAILED: "icon_color_resolve_failed",
  ICON_COLOR_RESOLVE_SLOW: "icon_color_resolve_slow",
  // Diagnostics for installs that never report onboarding_start (#479):
  // whether the tab was created, whether the page script ran at all, and
  // whether rendering failed.
  // TODO(#479): Remove these once the cause has been identified.
  ONBOARDING_TAB_OPENED: "onboarding_tab_opened",
  ONBOARDING_PAGE_LOADED: "onboarding_page_loaded",
  ONBOARDING_RENDER_ERROR: "onboarding_render_error",
  INSTALL_INIT_ERROR: "install_init_error",
  // The Hub's What's New page opened after an update (#563).
  WHATS_NEW_TAB_OPENED: "whats_new_tab_opened",
  // The settings removed from sync by uninstalling the extension on another
  // device were saved back (#651). `key_count` is the number of keys.
  SYNC_DATA_RESTORED: "sync_data_restored",
  // Hover card (#558): the outcome of each load (which backend was used, or
  // where it failed), and the actions on the card. Never the selected text.
  HOVER_CARD_RESULT: "hover_card_result",
  HOVER_CARD_ACTION: "hover_card_action",
  // Banners delivered to the options page (#656). `event_label` is the
  // banner id.
  BANNER_IMPRESSION: "banner_impression",
  BANNER_CLICK: "banner_click",
  BANNER_DISMISS: "banner_dismiss",
  // Options page behavior, to tell why users who open the options page stop
  // using the extension. Never what the user typed: only choices, counts and
  // durations (see services/optionScreenAnalytics.ts).
  OPTION_SECTION_VIEW: "option_section_view",
  OPTION_SETTING_CHANGE: "option_setting_change",
  OPTION_SCREEN_LEAVE: "option_screen_leave",
  COMMAND_ADD_ABANDON: "command_add_abandon",
  COMMAND_SAVE_ERROR: "command_save_error",
  // No "uninstall": the service worker is gone by then, so the Hub sends it
  // from the uninstall URL instead (selection-command-hub#275).
} as const

// Routes from the extension to the Hub, used as `event_label` of HUB_LINK_CLICK.
export const HUB_LINK_ROUTE = {
  BANNER: "banner",
  LOGIN: "login",
  COMMAND_TYPE_DIALOG: "command-type-dialog",
  SHARE_BUTTON: "share-button",
  SHARE_TOAST: "share-toast",
} as const

export type HubLinkRoute = (typeof HUB_LINK_ROUTE)[keyof typeof HUB_LINK_ROUTE]

export type AnalyticsEventName =
  (typeof ANALYTICS_EVENTS)[keyof typeof ANALYTICS_EVENTS]

// Coarse-grained category used to group per-command-type analytics events.
type CommandAnalyticsCategory = "search" | "aiprompt" | "other"

function getCommandAnalyticsCategory(
  openMode: OPEN_MODE,
): CommandAnalyticsCategory {
  const type = OPEN_MODE_TYPE_MAP[openMode]
  if (type === COMMAND_TYPE.SEARCH) return "search"
  if (type === COMMAND_TYPE.AI_PROMPT) return "aiprompt"
  return "other"
}

// Per-command-type analytics events, keyed by the coarse category derived
// from getCommandAnalyticsCategory().
const COMMAND_CREATE_EVENTS: Record<
  CommandAnalyticsCategory,
  AnalyticsEventName
> = {
  search: ANALYTICS_EVENTS.COMMAND_CREATE_SEARCH,
  aiprompt: ANALYTICS_EVENTS.COMMAND_CREATE_AIPROMPT,
  other: ANALYTICS_EVENTS.COMMAND_CREATE_OTHER,
}

const HUB_ADD_EVENTS: Record<CommandAnalyticsCategory, AnalyticsEventName> = {
  search: ANALYTICS_EVENTS.HUB_ADD_SEARCH,
  aiprompt: ANALYTICS_EVENTS.HUB_ADD_AIPROMPT,
  other: ANALYTICS_EVENTS.HUB_ADD_OTHER,
}

// Wraps a category->event lookup table into a getter keyed directly by
// OPEN_MODE, so callers don't need to know about CommandAnalyticsCategory.
function createCategoryEventGetter(
  events: Record<CommandAnalyticsCategory, AnalyticsEventName>,
) {
  return (openMode: OPEN_MODE): AnalyticsEventName =>
    events[getCommandAnalyticsCategory(openMode)]
}

export const getCommandCreateEvent = createCategoryEventGetter(
  COMMAND_CREATE_EVENTS,
)

export const getHubAddEvent = createCategoryEventGetter(HUB_ADD_EVENTS)

// The setting that each event follows, where it is not the usage data
// setting. Command executions, which the Hub counts per command, have their
// own.
const EVENT_SETTING: Partial<Record<AnalyticsEventName, PrivacySettingKey>> = {
  [ANALYTICS_EVENTS.SELECTION_COMMAND]: "commandCountEnabled",
}

type AnalyticsFilter = (name?: AnalyticsEventName) => boolean

const filterForSettings =
  (settings: PrivacySettings): AnalyticsFilter =>
  (name) =>
    isAllowedIn(settings, (name && EVENT_SETTING[name]) ?? "analyticsEnabled")

/**
 * Read the privacy settings once and return a check of whether the user
 * allows sending the given event, or usage data in general when no event is
 * given.
 */
async function loadAnalyticsFilter(): Promise<AnalyticsFilter> {
  try {
    const settings = await Storage.get<PrivacySettings>(STORAGE_KEY.PRIVACY)
    return filterForSettings(settings)
  } catch (e) {
    // Fail closed: send nothing unless the setting can be read.
    console.warn("[analytics] Failed to read the analytics setting:", e)
    return () => false
  }
}

/**
 * Whether the user allows sending the given event, or usage data in general
 * when no event is given. Read on every call, so a change applies to the
 * next event in any context.
 */
export async function isAnalyticsEnabled(
  name?: AnalyticsEventName,
): Promise<boolean> {
  return (await loadAnalyticsFilter())(name)
}

// https://developer.chrome.com/docs/extensions/how-to/integrate/google-analytics-4

export async function sendEvent(
  name: AnalyticsEventName,
  params: any,
  screen = SCREEN.CONTENT_SCRIPT,
) {
  logEvent(name, params, screen)
  if (SENDING_DISABLED) return

  // Respect the user's choice to stop sending this kind of data.
  if (!(await isAnalyticsEnabled(name))) {
    return
  }

  try {
    const sender = await resolveSender()
    await postEvent(sender, name, params, screen)
  } catch (e) {
    console.warn(e)
  }
}

// Ids every event is sent with, resolved from storage.
type SenderIds = {
  clientId: string
  hubLoggedIn: boolean
  sessionId: string
}

async function resolveSender(): Promise<SenderIds> {
  const [{ clientId, hubLoggedIn }, sessionId] = await Promise.all([
    getClientIdAndHubLoggedIn(),
    getOrCreateSessionId(),
  ])
  return { clientId, hubLoggedIn, sessionId }
}

// Posts one event. The request is started synchronously, before the first
// await, and `keepalive` lets it outlive the page that sent it.
async function postEvent(
  { clientId, hubLoggedIn, sessionId }: SenderIds,
  name: AnalyticsEventName,
  params: Record<string, unknown>,
  screen: SCREEN,
) {
  const endpoint = isDebug ? GA_DEBUG_ENDPOINT : GA_ENDPOINT
  const res = await fetch(
    `${endpoint}?measurement_id=${MEASUREMENT_ID}&api_secret=${API_SECRET}`,
    {
      method: "POST",
      body: JSON.stringify({
        // No `user_id`: usage data isn't linked to Hub accounts. Only
        // whether the user is logged in is sent, as `hub_logged_in`.
        client_id: clientId,
        events: [
          {
            name: name,
            params: {
              // Spread first so that callers can't override the fixed
              // fields below (e.g. `hub_logged_in`).
              ...params,
              page_title: APP_ID,
              app_version: VERSION,
              screen: screen,
              session_id: sessionId,
              engagement_time_msec: DEFAULT_ENGAGEMENT_TIME_IN_MSEC,
              hub_logged_in: String(hubLoggedIn),
            },
          },
        ],
      }),
      keepalive: true,
    },
  )
  if (isDebug) {
    console.log(await res.text())
  }
}

type UnloadEventSender = (
  name: AnalyticsEventName,
  params: Record<string, unknown>,
) => void

/**
 * Resolve the client and session ids now, and return a sender that starts
 * the request synchronously. For events sent while the page is being
 * unloaded (`pagehide`): sendEvent() first reads chrome.storage, which may
 * never finish once the page is going away, while a request already started
 * with `keepalive` is completed by the browser.
 */
export async function prepareUnloadEventSender(
  screen: SCREEN,
  signal: AbortSignal,
): Promise<UnloadEventSender> {
  const logOnly: UnloadEventSender = (name, params) =>
    logEvent(name, params, screen)
  if (SENDING_DISABLED || signal.aborted) return logOnly

  // Listen before the initial read. If a change arrives while the read is
  // pending, the read may be stale and must not overwrite that change.
  let latestFilter: AnalyticsFilter | undefined
  const unsubscribe = Storage.addListener<PrivacySettings | undefined>(
    STORAGE_KEY.PRIVACY,
    (settings) => {
      // Sync can briefly remove this key. Don't treat that as opting in.
      latestFilter =
        settings == null ? () => false : filterForSettings(settings)
    },
  )
  signal.addEventListener("abort", unsubscribe, { once: true })

  try {
    const [initialFilter, sender] = await Promise.all([
      loadAnalyticsFilter(),
      resolveSender(),
    ])
    return (name, params) => {
      logOnly(name, params)
      if (signal.aborted || !(latestFilter ?? initialFilter)(name)) return
      postEvent(sender, name, params, screen).catch((e) => console.warn(e))
    }
  } catch (error) {
    signal.removeEventListener("abort", unsubscribe)
    unsubscribe()
    throw error
  }
}

// Called on every HUB_LINK_CLICK, so the options page can record it as its
// last action without this module depending on the page's tracking.
const hubLinkClickListeners = new Set<(route: HubLinkRoute) => void>()

export function addHubLinkClickListener(
  listener: (route: HubLinkRoute) => void,
): () => void {
  hubLinkClickListeners.add(listener)
  return () => {
    hubLinkClickListeners.delete(listener)
  }
}

// Sends HUB_LINK_CLICK for the given route. Every route to the Hub lives on
// the options page, so the screen is fixed here.
export function sendHubLinkClick(route: HubLinkRoute) {
  hubLinkClickListeners.forEach((listener) => listener(route))
  return sendEvent(
    ANALYTICS_EVENTS.HUB_LINK_CLICK,
    { event_label: route },
    SCREEN.OPTION,
  )
}

// Reads CLIENT_ID and HUB_USER in a single chrome.storage.local.get call
// instead of two separate round trips, generating a client_id on first use.
// Only whether a Hub user is stored is returned, never the user's id.
export async function getClientIdAndHubLoggedIn(): Promise<{
  clientId: string
  hubLoggedIn: boolean
}> {
  const result = await chrome.storage.local.get([
    LOCAL_STORAGE_KEY.CLIENT_ID,
    LOCAL_STORAGE_KEY.HUB_USER,
  ])
  const clientId =
    (result[LOCAL_STORAGE_KEY.CLIENT_ID] as string | undefined) ||
    (await getOrCreateClientId())
  const hubUser = result[LOCAL_STORAGE_KEY.HUB_USER] as HubUser | null
  // A stored user with an id means the user is logged in to the Hub.
  return { clientId, hubLoggedIn: Boolean(hubUser?.id) }
}

// In-flight creation shared by concurrent callers in this context.
let pendingClientId: Promise<string> | null = null

/**
 * Read the client_id, generating and persisting one if none exists yet.
 *
 * The read-then-write is not atomic, so concurrent callers could each
 * generate a different id and split one install into two GA4 clients
 * (#479). Concurrent calls within a context therefore share one in-flight
 * promise, and the service worker settles the id on install before any
 * other context (e.g. the onboarding page) can run.
 */
export function getOrCreateClientId(): Promise<string> {
  if (!pendingClientId) {
    pendingClientId = (async () => {
      let clientId = await Storage.get<string>(LOCAL_STORAGE_KEY.CLIENT_ID)
      if (!clientId) {
        clientId = crypto.randomUUID()
        await Storage.set(LOCAL_STORAGE_KEY.CLIENT_ID, clientId)
      }
      return clientId
    })().finally(() => {
      pendingClientId = null
    })
  }
  return pendingClientId
}

// GA4 caps event parameter values at 100 characters.
const MAX_PARAM_LENGTH = 100

const truncateParam = (value: string): string =>
  value.slice(0, MAX_PARAM_LENGTH)

// Matches URLs of any scheme (https:, chrome-extension:, file:, ...).
const URL_PATTERN = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi

/**
 * Format a caught error as a GA4 event parameter value. URLs are masked so
 * that page addresses, local file paths and the extension id do not leave
 * the browser.
 */
export const toErrorMessageParam = (error: unknown): string =>
  truncateParam(
    (error instanceof Error ? error.message : String(error)).replace(
      URL_PATTERN,
      "<url>",
    ),
  )

type NavigatorWithUAData = Navigator & {
  userAgentData?: { brands?: { brand: string; version: string }[] }
}

/**
 * Browser details that Measurement Protocol does not collect on its own
 * (device/browser are "(not set)" in GA4), used to tell Chromium-based
 * browsers and automated environments apart. Works in both window and
 * service worker contexts.
 */
export function getBrowserEnvironmentParams(): {
  browser_brands: string
  is_webdriver: string
} {
  const nav = globalThis.navigator as NavigatorWithUAData | undefined
  const brands = (nav?.userAgentData?.brands ?? [])
    // Skip GREASE entries such as "Not A(Brand" or "Not)A;Brand". Their
    // spelling varies by version; a missed one only adds noise to the value.
    .filter(({ brand }) => !/not.a.brand/i.test(brand))
    .map(({ brand, version }) => `${brand}/${version}`)
    .join(",")
  return {
    browser_brands: truncateParam(brands || "unknown"),
    is_webdriver: String(nav?.webdriver ?? "unknown"),
  }
}

async function getOrCreateSessionId() {
  let sessionData = await Storage.get<SessionData | null>(
    SESSION_STORAGE_KEY.SESSION_DATA,
  )
  const currentTimeInMs = Date.now()
  if (sessionData && sessionData.timestamp) {
    const durationInMin = (currentTimeInMs - sessionData.timestamp) / 60000
    if (durationInMin > SESSION_EXPIRATION_IN_MIN) {
      sessionData = null
    } else {
      sessionData.timestamp = currentTimeInMs
      await Storage.set(SESSION_STORAGE_KEY.SESSION_DATA, sessionData)
    }
  }
  if (!sessionData) {
    sessionData = {
      session_id: currentTimeInMs.toString(),
      timestamp: currentTimeInMs,
    }
    await Storage.set(SESSION_STORAGE_KEY.SESSION_DATA, sessionData)
  }
  return sessionData.session_id
}
