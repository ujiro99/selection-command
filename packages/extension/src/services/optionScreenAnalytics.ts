import {
  ANALYTICS_EVENTS,
  sendEvent,
  sendHubLinkClick,
  prepareUnloadEventSender,
  truncateParam,
  type HubLinkRoute,
} from "@/services/analytics"
import {
  Storage,
  LOCAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
} from "@/services/storage"
import { getUILanguage } from "@/services/i18n"
import {
  DefaultCommands,
  GLOBAL_DEFAULT_COMMAND_SET,
  LOCALE_COMMANDS,
  getDefaultCommandSetKey,
} from "@/services/option/defaultSettings"
import { resolveCommandSource } from "@/services/commandSource"
import {
  OPTION_OPEN_SOURCE,
  consumeOptionOpenSource,
  type OptionOpenSource,
} from "@/services/optionOpenSource"
import { readSelectionActivity } from "@/services/selectionActivity"
import { isAiPromptCommand, isSearchCommand } from "@/lib/commandGuards"
import {
  COMMAND_SOURCE_TYPE,
  OPTION_SECTIONS,
  SCREEN,
  type OptionSection,
} from "@/const"
import type { Command, SelectionCommand } from "@/types"

/*
 * Analytics of the options page, to tell why users who open it stop using
 * the extension (see the design doc linked from the PR). Only choices,
 * counts and durations are sent: never what the user typed (URLs, titles,
 * prompts), the selected text or the pages they visit.
 */

/** The last thing the user did on the page, sent with option_screen_leave. */
export type OptionLastAction =
  | "none"
  | "section_view"
  | "dialog_open"
  | "save_error"
  | "command_create"
  | "command_edit"
  | "command_remove"
  | "setting_change"
  | "hub_link"

/** The dialog open on the page, sent with option_screen_leave. */
export type OptionDialog = "none" | "command_type" | "command_edit"

// A section counts as viewed once it crosses the middle band of the
// viewport for this long. The band works for sections of any height.
const SECTION_DWELL_MS = 1000
const SECTION_BAND_MARGIN = "-40% 0px -40% 0px"
// Sections render after the settings load, so they are looked up again.
const SECTION_LOOKUP_INTERVAL_MS = 500
const SECTION_LOOKUP_ATTEMPTS = 20
// How long an open page waits before it reads a source recorded while it is
// open: the record may be for a reload of this tab, which the new page reads
// as it loads.
const REOPEN_WAIT_MS = 1000
// A section reached within this time of a click in the table of contents
// counts as reached through it.
const TOC_CLICK_TTL_MS = 3000
// A setting change is sent once it has settled for this long.
const SETTING_CHANGE_SETTLE_MS = 3000
// Times since the last selection or menu older than this are not sent.
const MAX_ACTIVITY_AGE_MS = 10 * 60 * 1000

type CommandDialogSession = {
  commandType: string
  isNew: boolean
  openedAt: number
  assistUsed: boolean
  hadError: boolean
}

type TrackerState = {
  started: boolean
  openedAt: number
  openSource: OptionOpenSource
  installedAt: number | null
  visibleMs: number
  visibleSince: number | null
  sectionsViewed: Set<OptionSection>
  lastSection: OptionSection | null
  maxScrollPct: number
  commandsAdded: number
  commandsRemoved: number
  dialog: OptionDialog
  lastAction: OptionLastAction
  pendingToc: { section: string; at: number } | null
  commandDialog: CommandDialogSession | null
  // Settings changed but not sent yet, with the value to send.
  pendingSettings: Map<
    string,
    { value: string | undefined; timer: ReturnType<typeof setTimeout> }
  >
  sentSettings: Set<string>
}

const createState = (): TrackerState => ({
  started: false,
  openedAt: Date.now(),
  openSource: OPTION_OPEN_SOURCE.DIRECT,
  installedAt: null,
  visibleMs: 0,
  visibleSince: null,
  sectionsViewed: new Set(),
  lastSection: null,
  maxScrollPct: 0,
  commandsAdded: 0,
  commandsRemoved: 0,
  dialog: "none",
  lastAction: "none",
  pendingToc: null,
  commandDialog: null,
  pendingSettings: new Map(),
  sentSettings: new Set(),
})

let state = createState()

type EventName = Parameters<typeof sendEvent>[0]
type Sender = (name: EventName, params: Record<string, unknown>) => unknown

const send = (name: EventName, params: Record<string, unknown>) =>
  sendEvent(name, params, SCREEN.OPTION)

const minutesSinceInstall = (): number | undefined =>
  state.installedAt == null
    ? undefined
    : Math.max(0, Math.floor((Date.now() - state.installedAt) / 60000))

// Leaves out parameters with no value, so GA4 does not store empty ones.
const compact = (params: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined))

// ---------------------------------------------------------------------------
// Search hosts
// ---------------------------------------------------------------------------

// Public services sent as they are in `search_host`, besides the hosts of
// every locale's default commands. Any other host is sent as "other", so
// that the hosts of intranet or personal sites never leave the browser.
const EXTRA_KNOWN_HOSTS = [
  "bing.com",
  "duckduckgo.com",
  "wikipedia.org",
  "deepl.com",
  "github.com",
  "stackoverflow.com",
  "reddit.com",
  "x.com",
  "twitter.com",
  "ebay.com",
  "amazon.com",
  "amazon.co.uk",
  "amazon.ca",
  "amazon.com.au",
  "amazon.com.mx",
  "mercadolibre.com.mx",
  "mercadolibre.com.ar",
  "shopee.tw",
  "google.com.tw",
  "perplexity.ai",
  "chatgpt.com",
  "claude.ai",
  "weblio.jp",
  "merriam-webster.com",
  "dictionary.cambridge.org",
]

const normalizeHost = (host: string): string =>
  host.toLowerCase().replace(/^www\./, "")

const hostOfUrl = (url: string | undefined): string | null => {
  if (!url) return null
  try {
    // Search URLs carry %s in the query, which URL accepts as is.
    return normalizeHost(new URL(url).hostname)
  } catch {
    return null
  }
}

const hostsOf = (commands: Command[]): Set<string> => {
  const hosts = new Set<string>()
  for (const command of commands) {
    const host = hostOfUrl((command as { searchUrl?: string }).searchUrl)
    if (host) hosts.add(host)
  }
  return hosts
}

let knownHostsCache: {
  all: Set<string>
  byLocale: Map<string, Set<string>>
} | null = null

const getKnownHosts = () => {
  if (knownHostsCache == null) {
    const byLocale = new Map<string, Set<string>>()
    for (const [key, commands] of Object.entries(LOCALE_COMMANDS)) {
      byLocale.set(key, hostsOf(commands))
    }
    byLocale.set(GLOBAL_DEFAULT_COMMAND_SET, hostsOf(DefaultCommands))
    const all = new Set<string>(EXTRA_KNOWN_HOSTS)
    byLocale.forEach((hosts) => hosts.forEach((h) => all.add(h)))
    knownHostsCache = { all, byLocale }
  }
  return knownHostsCache
}

// The longest known host that the host is or is a subdomain of.
const matchHost = (host: string, known: Set<string>): string | null => {
  let match: string | null = null
  for (const k of known) {
    const matches = host === k || host.endsWith(`.${k}`)
    if (matches && k.length > (match?.length ?? 0)) match = k
  }
  return match
}

type HostScope = "own_default" | "other_locale_default" | "not_default" | "none"

/**
 * The host of a search command's URL as sent in `search_host`, and whether
 * the default commands of the user's locale, or of another locale, have it.
 */
export function getSearchHostParams(searchUrl: string | undefined): {
  search_host: string
  host_scope: HostScope
} {
  const host = hostOfUrl(searchUrl)
  if (host == null) return { search_host: "other", host_scope: "not_default" }
  const { all, byLocale } = getKnownHosts()
  const ownKey = getDefaultCommandSetKey(getUILanguage())
  const own = byLocale.get(ownKey) ?? new Set<string>()
  // The exact host: a default of google.com does not cover
  // translate.google.com, a service the default menu lacks.
  let scope: HostScope = "not_default"
  if (own.has(host)) {
    scope = "own_default"
  } else {
    for (const [key, hosts] of byLocale) {
      if (key !== ownKey && hosts.has(host)) {
        scope = "other_locale_default"
        break
      }
    }
  }
  return { search_host: matchHost(host, all) ?? "other", host_scope: scope }
}

/** Extra parameters of command_create_*. Never throws. */
export function getCommandCreateParams(
  command: SelectionCommand,
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    host_scope: "none",
    assist_used: String(state.commandDialog?.assistUsed ?? false),
  }
  try {
    if (isAiPromptCommand(command)) {
      const serviceId = command.aiPromptOption?.serviceId
      if (serviceId) params.ai_service = truncateParam(serviceId)
    } else if (isSearchCommand(command)) {
      Object.assign(params, getSearchHostParams(command.searchUrl))
    }
  } catch (e) {
    console.warn("Failed to get the command parameters:", e)
  }
  return params
}

/** Extra parameters of command_remove. Never throws. */
export function getCommandRemoveParams(
  command: SelectionCommand,
): Record<string, unknown> {
  try {
    const { sourceType } = resolveCommandSource(command)
    return compact({
      source_type: sourceType,
      // The ids of default commands are fixed, so they tell which default
      // was removed. The ids of other commands are never sent here.
      command_id:
        sourceType === COMMAND_SOURCE_TYPE.DEFAULT ? command.id : undefined,
      minutes_since_install: minutesSinceInstall(),
    })
  } catch (e) {
    console.warn("Failed to get the command parameters:", e)
    return {}
  }
}

// ---------------------------------------------------------------------------
// Actions on the page
// ---------------------------------------------------------------------------

/** Record what the user did last, and count added and removed commands. */
export function recordOptionAction(action: OptionLastAction): void {
  state.lastAction = action
  if (action === "command_create") state.commandsAdded++
  if (action === "command_remove") state.commandsRemoved++
}

/** Record the dialog open on the page ("none" once it is closed). */
export function setOptionDialog(dialog: OptionDialog): void {
  state.dialog = dialog
  if (dialog !== "none") recordOptionAction("dialog_open")
}

/** Record a click in the table of contents, sent as `via` of the section. */
export function noteTocClick(section: string): void {
  state.pendingToc = { section, at: Date.now() }
}

/** Record a click on a link to the Hub, and send hub_link_click. */
export function recordHubLinkClick(route: HubLinkRoute): void {
  recordOptionAction("hub_link")
  void sendHubLinkClick(route)
}

const flushSetting = (setting: string, sender: Sender = send) => {
  const pending = state.pendingSettings.get(setting)
  if (pending == null) return
  clearTimeout(pending.timer)
  state.pendingSettings.delete(setting)
  state.sentSettings.add(setting)
  sender(
    ANALYTICS_EVENTS.OPTION_SETTING_CHANGE,
    compact({
      setting,
      value: pending.value == null ? undefined : truncateParam(pending.value),
    }),
  )
}

/**
 * Record a change of a setting. Sent once per setting and page view, with
 * the value it settles on. `value` is given only for settings with a fixed
 * set of choices.
 */
export function recordSettingChange(setting: string, value?: string): void {
  recordOptionAction("setting_change")
  if (state.sentSettings.has(setting)) return
  clearTimeout(state.pendingSettings.get(setting)?.timer)
  state.pendingSettings.set(setting, {
    value,
    timer: setTimeout(() => flushSetting(setting), SETTING_CHANGE_SETTLE_MS),
  })
}

// Settings with events of their own.
const UNREPORTED_SETTINGS = new Set(["commands", "folders"])

/**
 * Record a field of the settings form the user changed, by its name (e.g.
 * "startupMethod.method"), as a change of its top-level setting. The value
 * is sent only for choices, never free text or numbers.
 */
export function recordSettingFieldChange(
  name: string | undefined,
  values: object | undefined,
): void {
  const setting = name?.split(".")[0]
  if (!setting || UNREPORTED_SETTINGS.has(setting)) return
  const value = (values as Record<string, unknown> | undefined)?.[setting]
  if (typeof value === "boolean") {
    recordSettingChange(setting, String(value))
  } else if (setting === "startupMethod") {
    const method = (value as { method?: unknown } | undefined)?.method
    recordSettingChange(
      setting,
      typeof method === "string" ? method : undefined,
    )
  } else {
    recordSettingChange(setting)
  }
}

// ---------------------------------------------------------------------------
// Command dialogs
// ---------------------------------------------------------------------------

/** Start a session of the command edit dialog. */
export function beginCommandDialog(commandType: string, isNew: boolean): void {
  state.commandDialog = {
    commandType,
    isNew,
    openedAt: Date.now(),
    assistUsed: false,
    hadError: false,
  }
  setOptionDialog("command_edit")
}

/** Record that the search URL assist was used in the open dialog. */
export function markCommandDialogAssistUsed(): void {
  if (state.commandDialog) state.commandDialog.assistUsed = true
}

/**
 * Send command_save_error for a save stopped by the validation, with the
 * first invalid field and the kind of error. Never the value.
 */
export function sendCommandSaveError(
  commandType: string,
  field: string,
  reason: string,
): void {
  if (state.commandDialog) state.commandDialog.hadError = true
  recordOptionAction("save_error")
  send(ANALYTICS_EVENTS.COMMAND_SAVE_ERROR, {
    command_type: commandType,
    field: truncateParam(field),
    reason: truncateParam(reason),
  })
}

export type CloseReason =
  | "saved"
  // Went back to the type selection, which is not an abandon.
  | "change_type"
  | "cancel"
  | "escape"
  | "outside"
  | "other"

/**
 * End the session of the command edit dialog. A new command closed without
 * being saved is sent as command_add_abandon.
 */
export function endCommandDialog(
  closeBy: CloseReason,
  filledCount: number,
): void {
  const session = state.commandDialog
  state.commandDialog = null
  // The type selection may already be open in its place.
  if (state.dialog === "command_edit") setOptionDialog("none")
  if (session == null || !session.isNew) return
  if (closeBy === "saved" || closeBy === "change_type") return
  send(ANALYTICS_EVENTS.COMMAND_ADD_ABANDON, {
    stage: "edit",
    command_type: session.commandType,
    ms_in_dialog: Date.now() - session.openedAt,
    filled_count: filledCount,
    had_error: String(session.hadError),
    close_by: closeBy,
    assist_used: String(session.assistUsed),
  })
}

/** Send command_add_abandon for the type selection closed with no choice. */
export function sendCommandTypeAbandon(openedAt: number): void {
  send(ANALYTICS_EVENTS.COMMAND_ADD_ABANDON, {
    stage: "type_select",
    ms_in_dialog: Date.now() - openedAt,
  })
}

// ---------------------------------------------------------------------------
// Page tracking
// ---------------------------------------------------------------------------

const updateVisibility = () => {
  const now = Date.now()
  if (state.visibleSince != null) {
    state.visibleMs += now - state.visibleSince
    state.visibleSince = null
  }
  if (document.visibilityState === "visible") state.visibleSince = now
}

const visibleMsNow = () =>
  state.visibleMs +
  (state.visibleSince == null ? 0 : Date.now() - state.visibleSince)

const updateScroll = () => {
  const doc = document.documentElement
  const height = Math.max(doc.scrollHeight, 1)
  const pct = ((window.scrollY + window.innerHeight) / height) * 100
  // Bucketed to quarters, as only the rough depth matters.
  const bucket = Math.min(100, Math.floor(pct / 25) * 25)
  if (bucket > state.maxScrollPct) state.maxScrollPct = bucket
  // Nothing more to learn once the bottom is reached.
  if (state.maxScrollPct >= 100) {
    window.removeEventListener("scroll", updateScroll)
  }
}

const markSectionViewed = (section: OptionSection) => {
  // The section on screen when the page is closed, even one seen before.
  state.lastSection = section
  if (state.sectionsViewed.has(section)) return
  state.sectionsViewed.add(section)
  if (state.lastAction === "none") state.lastAction = "section_view"
  const toc = state.pendingToc
  const viaToc =
    toc != null &&
    toc.section === section &&
    Date.now() - toc.at <= TOC_CLICK_TTL_MS
  send(ANALYTICS_EVENTS.OPTION_SECTION_VIEW, {
    section,
    via: viaToc ? "toc" : "scroll",
    ms_since_open: Date.now() - state.openedAt,
  })
}

const observeSections = (signal: AbortSignal) => {
  if (typeof IntersectionObserver === "undefined") return
  const timers = new Map<Element, ReturnType<typeof setTimeout>>()
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const section = entry.target.id as OptionSection
        clearTimeout(timers.get(entry.target))
        timers.delete(entry.target)
        if (entry.isIntersecting) {
          timers.set(
            entry.target,
            setTimeout(() => markSectionViewed(section), SECTION_DWELL_MS),
          )
        }
      }
    },
    { rootMargin: SECTION_BAND_MARGIN },
  )
  const observed = new Set<string>()
  let attempts = 0
  const lookUp = () => {
    for (const id of OPTION_SECTIONS) {
      if (observed.has(id)) continue
      const elm = document.getElementById(id)
      if (elm) {
        observer.observe(elm)
        observed.add(id)
      }
    }
    attempts++
    if (
      observed.size < OPTION_SECTIONS.length &&
      attempts < SECTION_LOOKUP_ATTEMPTS &&
      !signal.aborted
    ) {
      setTimeout(lookUp, SECTION_LOOKUP_INTERVAL_MS)
    }
  }
  lookUp()
  signal.addEventListener("abort", () => {
    observer.disconnect()
    timers.forEach((t) => clearTimeout(t))
  })
}

const getOpenedParams = async (): Promise<Record<string, unknown>> => {
  const [openSource, installedAt, openedBefore, activity] = await Promise.all([
    consumeOptionOpenSource(),
    Storage.get<number | null>(LOCAL_STORAGE_KEY.INSTALLED_AT).catch(
      () => null,
    ),
    Storage.get<boolean>(LOCAL_STORAGE_KEY.OPTION_PAGE_OPENED).catch(
      () => null,
    ),
    readSelectionActivity(),
  ])
  state.openSource = openSource
  state.installedAt = typeof installedAt === "number" ? installedAt : null
  const now = Date.now()
  const ageOf = (at?: number) =>
    at != null && now - at >= 0 && now - at <= MAX_ACTIVITY_AGE_MS
      ? now - at
      : undefined
  const locale = getUILanguage()
  return compact({
    open_source: openSource,
    tab_reused: "false",
    // Unknown for installs made before the install time was saved, whose
    // first open on this version is not their first open.
    is_first_open:
      state.installedAt == null || openedBefore == null
        ? "unknown"
        : String(!openedBefore),
    minutes_since_install: minutesSinceInstall(),
    ui_locale: truncateParam(locale),
    default_set: getDefaultCommandSetKey(locale),
    ms_since_last_selection: ageOf(activity.selectedAt),
    ms_since_last_popup: ageOf(activity.menuShownAt),
  })
}

/**
 * Send option_screen_opened for an open page that was brought to the front
 * again, which does not load the page.
 */
const sendReopened = async (): Promise<void> => {
  const openSource = await consumeOptionOpenSource()
  // Read by a page that loaded in the meantime, or too old.
  if (openSource === OPTION_OPEN_SOURCE.DIRECT) return
  await send(
    ANALYTICS_EVENTS.OPTION_SCREEN_OPENED,
    compact({
      open_source: openSource,
      tab_reused: "true",
      is_first_open: "false",
      minutes_since_install: minutesSinceInstall(),
    }),
  )
}

const watchReopens = (signal: AbortSignal): void => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const removeListener = Storage.addListener(
    SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE,
    (newValue) => {
      if (newValue == null) return
      clearTimeout(timer)
      timer = setTimeout(() => void sendReopened(), REOPEN_WAIT_MS)
    },
  )
  signal.addEventListener("abort", () => {
    removeListener()
    clearTimeout(timer)
  })
}

const getLeaveParams = (): Record<string, unknown> => ({
  open_source: state.openSource,
  ms_open: Date.now() - state.openedAt,
  ms_visible: visibleMsNow(),
  sections_viewed: state.sectionsViewed.size,
  last_section: state.lastSection ?? "none",
  max_scroll_pct: state.maxScrollPct,
  commands_added: state.commandsAdded,
  commands_removed: state.commandsRemoved,
  settings_changed: state.sentSettings.size + state.pendingSettings.size,
  dialog_open: state.dialog,
  last_action: state.lastAction,
})

/**
 * Start tracking the options page: sends option_screen_opened, then the
 * sections viewed and option_screen_leave when the page is closed. Runs
 * once per page load. Never rejects.
 */
export async function startOptionScreenTracking(): Promise<void> {
  if (state.started) return
  state.started = true
  state.openedAt = Date.now()
  const controller = new AbortController()
  const { signal } = controller

  try {
    updateVisibility()
    // Measured on scroll only: before the settings render, the page is no
    // taller than the window and would read as fully scrolled.
    document.addEventListener("visibilitychange", updateVisibility, { signal })
    window.addEventListener("scroll", updateScroll, {
      signal,
      passive: true,
    })
    observeSections(signal)

    // Prepared ahead of time, as the page may be going away when it is used.
    const unloadSender = prepareUnloadEventSender(SCREEN.OPTION, signal).catch(
      (e) => {
        console.warn("Failed to prepare the leave event:", e)
        return null
      },
    )
    let leaveSender: Awaited<typeof unloadSender> = null
    void unloadSender.then((s) => (leaveSender = s))

    window.addEventListener(
      "pagehide",
      () => {
        updateVisibility()
        const sender: Sender = leaveSender ?? send
        Array.from(state.pendingSettings.keys()).forEach((setting) =>
          flushSetting(setting, sender),
        )
        sender(ANALYTICS_EVENTS.OPTION_SCREEN_LEAVE, getLeaveParams())
        controller.abort()
      },
      { once: true },
    )

    const params = await getOpenedParams()
    // Saved before the event is sent, which may not finish if the page is
    // closed at once.
    void Storage.set(LOCAL_STORAGE_KEY.OPTION_PAGE_OPENED, true).catch(
      () => undefined,
    )
    if (!signal.aborted) watchReopens(signal)
    await send(ANALYTICS_EVENTS.OPTION_SCREEN_OPENED, params)
  } catch (e) {
    console.warn("Failed to start the option page analytics:", e)
  }
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  reset: () => {
    state.pendingSettings.forEach(({ timer }) => clearTimeout(timer))
    state = createState()
  },
  getState: () => state,
  getLeaveParams,
  markSectionViewed,
}
