import {
  BrowserClient,
  defaultStackParser,
  getDefaultIntegrations,
  makeFetchTransport,
  Scope,
  ErrorEvent,
} from "@sentry/browser"
import { isDebug, POPUP_ENABLED } from "@/const"
import type { UserSettings, PrivacySettings } from "@/types"
import { STORAGE_KEY } from "@/services/storage/const"
import { isErrorReportAllowedIn } from "@/services/analyticsSetting"

const VITE_SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN

// Global Sentry instance
let sentryScope: Scope | null = null

// Whether the user allows sending error reports (selection-command-hub#393).
// The flag follows changes of the setting so that turning it off stops
// reports from contexts that are already running.
let reportingAllowed = false

// Storage keys in chrome.storage.sync: the user settings, for the page
// rules, and the privacy choices.
const USER_SETTINGS_KEY = `${STORAGE_KEY.USER}`
const PRIVACY_KEY = `${STORAGE_KEY.PRIVACY}`

async function readSettings(): Promise<{
  userSettings: UserSettings | undefined
  privacy: PrivacySettings | undefined
}> {
  const result = await chrome.storage.sync.get([USER_SETTINGS_KEY, PRIVACY_KEY])
  return {
    userSettings: result[USER_SETTINGS_KEY] as UserSettings | undefined,
    privacy: result[PRIVACY_KEY] as PrivacySettings | undefined,
  }
}

// Whether this context already follows the setting, so that the listener is
// registered only once.
let followingSetting = false

// Counts the changes of the setting seen by the listener, so that
// initSentry can tell whether the settings it read are already stale.
let settingChanges = 0

function followReportingSetting(): void {
  if (followingSetting) return
  followingSetting = true
  chrome.storage.onChanged.addListener((changes, areaName) => {
    const change = changes[PRIVACY_KEY]
    if (areaName !== "sync" || !change) return
    const allowed = isErrorReportAllowedIn(
      change.newValue as PrivacySettings | undefined,
    )
    const wasAllowed = isErrorReportAllowedIn(
      change.oldValue as PrivacySettings | undefined,
    )
    reportingAllowed = allowed
    settingChanges++
    // A context that started while reporting was off has no client yet, so
    // turning reporting back on initializes it.
    if (allowed && !wasAllowed && !isInitialized()) {
      initSentry().catch((error) => {
        console.error("Failed to initialize Sentry:", error)
      })
    }
  })
}

// Check if the current page should skip Sentry initialization based on pageRule settings
function shouldSkipSentryForCurrentPage(
  userSettings: UserSettings | undefined,
): boolean {
  try {
    // Get current URL
    const currentUrl = typeof window !== "undefined" ? window.location.href : ""
    if (!currentUrl) return false

    if (!userSettings?.pageRules) return false

    // Check if current URL matches any pageRule with popupEnabled = false
    for (const rule of userSettings.pageRules) {
      if (rule.urlPattern && rule.popupEnabled === POPUP_ENABLED.DISABLE) {
        const regex = new RegExp(rule.urlPattern)
        if (regex.test(currentUrl)) {
          return true // Skip Sentry initialization
        }
      }
    }

    return false
  } catch (error) {
    // If a pageRule cannot be checked (e.g. an invalid pattern), don't skip
    // initialization
    console.warn("Failed to check pageRule settings:", error)
    return false
  }
}

// Reduces a URL to what is needed to tell where an error happened. Page URLs
// keep only their origin (scheme and host): the extension opens URLs built
// from the selected text (search URLs and the like), so their path, query and
// hash may contain it, and the privacy policy promises that the selected text
// is never sent. URLs of the extension itself keep their path, which carries
// no user data and tells which page or script failed.
function sanitizeUrl(url: string): string {
  try {
    const urlObj = new URL(url)
    if (isExtensionUrl(url)) {
      return `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`
    }
    // Opaque origins (file:, data:, ...) serialize as "null".
    return urlObj.origin !== "null" ? urlObj.origin : urlObj.protocol
  } catch (error) {
    // If URL parsing fails, return empty string
    console.warn("Failed to sanitize URL:", error)
    return ""
  }
}

// URLs written inside free text, such as error messages. A URL ends only at
// whitespace or at a character that URLs never hold unencoded. Quotes,
// parentheses and brackets are part of it: encodeURIComponent leaves ' ( )
// as they are, and page URLs may hold [ ] { } too, so ending the URL there
// would leave the rest of it, and the selected text in it, in the message.
const URL_IN_TEXT_PATTERN = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"`<>]+/gi

// Characters that enclose a URL in text, mapped to the one that closes it.
const URL_ENCLOSERS: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
  "'": "'",
}

// Punctuation that may follow a URL in a sentence.
const SENTENCE_PUNCTUATION = ".,;:!?"

// Replaces the URLs inside a text with their sanitized form. Punctuation that
// most likely follows the URL rather than belongs to it, such as the ")." of
// "(https://example.com/a).", is kept after the sanitized URL. Only those
// characters are kept, so no text of the URL is left behind.
function sanitizeUrlsInText(text: string): string {
  return text.replace(URL_IN_TEXT_PATTERN, (match: string, offset: number) => {
    let end = match.length
    while (end > 0 && SENTENCE_PUNCTUATION.includes(match[end - 1])) end--
    const closer = URL_ENCLOSERS[text[offset - 1]]
    if (closer && match[end - 1] === closer) end--
    return sanitizeUrl(match.slice(0, end)) + match.slice(end)
  })
}

// Deeper than the SDK ever normalizes extra data (normalizeDepth is 3).
const MAX_SANITIZE_DEPTH = 10

// Replaces the URLs inside every string of a value, such as the
// "__serialized__" copy the SDK adds to extra when a non-Error object is
// captured as an exception.
function sanitizeUrlsInValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return sanitizeUrlsInText(value)
  if (value == null || typeof value !== "object") return value
  // Never send what was not checked.
  if (depth >= MAX_SANITIZE_DEPTH) return "[Object]"
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeUrlsInValue(item, depth + 1))
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      sanitizeUrlsInValue(item, depth + 1),
    ]),
  )
}

// Check if Sentry is initialized
function isInitialized(): boolean {
  return sentryScope !== null
}

// URL schemes that identify code shipped with the extension itself.
// Content scripts share the window with the host page, so the global error
// listener also captures the page's own script errors. Stack frames from
// these origins are how we tell our errors apart from the page's.
const EXTENSION_URL_PREFIXES = [
  "chrome-extension://",
  "moz-extension://",
  "safari-web-extension://",
]

type StackFrameLike = { filename?: string; abs_path?: string }

// Matches frame locations that are real URLs (scheme://...). Frames such as
// "<anonymous>", "[native code]" or an empty filename (eval, new Function,
// native callbacks) tell us nothing about where the code came from.
const URL_LIKE_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i

function getFrameUrl(frame: StackFrameLike): string {
  // Use || so that an empty filename still falls back to abs_path.
  return frame.filename || frame.abs_path || ""
}

function isExtensionUrl(url: string): boolean {
  return EXTENSION_URL_PREFIXES.some((prefix) => url.startsWith(prefix))
}

function isExtensionFrame(frame: StackFrameLike): boolean {
  return isExtensionUrl(getFrameUrl(frame))
}

// Returns true when any stack frame belongs to the extension, false when
// URL-bearing frames exist but none of them do, and null when the origin
// cannot be determined, in which case the event should be kept. The origin
// is undeterminable when the event carries no stack frames (e.g. a rejected
// string) or when none of its frames has a URL (e.g. only "<anonymous>"
// frames from eval / new Function).
//
// Note: a stack can be truncated (Error.stackTraceLimit, Sentry's frame
// limit), so an extension callback invoked deep inside page code may lose
// its own frame and be dropped. Such drops are counted in Sentry's client
// reports as "before_send" discards.
function hasExtensionFrame(event: ErrorEvent): boolean | null {
  // The SDK attaches stack traces only under exception.values; chained
  // exceptions (error.cause) each carry their own frames.
  const frames: StackFrameLike[] = (event.exception?.values ?? []).flatMap(
    (value) => value.stacktrace?.frames ?? [],
  )
  const urlFrames = frames.filter((frame) =>
    URL_LIKE_PATTERN.test(getFrameUrl(frame)),
  )
  if (urlFrames.length === 0) return null
  return urlFrames.some(isExtensionFrame)
}

// Error messages caused by the browser environment or by user data rather
// than by a bug in the extension. They are not actionable and, at their observed volume,
// exhaust the Sentry quota on their own (the top issues in the 2026-12-05
// to 2026-12-12 weekly report were almost entirely these).
// Matched against every exception of the chain, so they are dropped even
// when wrapped by another error.
const IGNORED_ERROR_SUBSTRINGS = [
  // The extension was updated while content scripts are still running.
  // Users need to reload the page.
  "Extension context invalidated",
  // A message was sent to a tab or frame with no listener (no content
  // script there, chrome:// page, tab already closed, ...).
  "Could not establish connection. Receiving end does not exist",
  // An API call raced with the browser shutting down.
  "The browser is shutting down",
  // A page action step holds an XPath the user recorded or wrote, which the
  // extension cannot fix. The message also quotes the selector, which may
  // contain text of the page.
  "Invalid XPath",
]

// Exact-match counterpart of the list above, matched against the thrown
// (outermost) exception only. A bare "Failed to fetch" is a network failure
// nobody can act on, while call sites that matter wrap it with context
// (e.g. "Failed to load CSS file: ..." with the fetch error as its cause),
// and those must stay visible.
const IGNORED_ERROR_MESSAGES = ["Failed to fetch"]

// Custom beforeSend hook to sanitize data
const customBeforeSend = (event: ErrorEvent): ErrorEvent | null => {
  const values = event.exception?.values
  if (values && values.length > 0) {
    // Filter out null/empty errors (e.g., Error: null from null rejections)
    const hasMessage = values.some(
      (v) => v.value != null && v.value !== "" && v.value !== "null",
    )
    if (!hasMessage) {
      return null
    }

    // The type is matched as well, as it was before these lists existed:
    // some environments report a message-like string as the type.
    const isIgnoredValue = (value: (typeof values)[number]) =>
      IGNORED_ERROR_SUBSTRINGS.some(
        (ignored) =>
          value.value?.includes(ignored) || value.type?.includes(ignored),
      )
    // Linked errors put each cause before the error that wraps it, so the
    // thrown exception is the last one, not values[0].
    const thrown = values[values.length - 1]
    if (
      values.some(isIgnoredValue) ||
      IGNORED_ERROR_MESSAGES.includes(thrown.value ?? "")
    ) {
      return null
    }
  }

  // Drop errors that provably come from the host page's scripts rather
  // than the extension itself. They are not actionable for us and only
  // add noise (and quota usage). Events without stack frames are kept,
  // because their origin cannot be determined.
  if (hasExtensionFrame(event) === false) {
    return null
  }

  // Sanitize URL information
  if (event.request?.url) {
    event.request.url = sanitizeUrl(event.request.url)
  }

  // The page's referrer may carry the selected text as well.
  const referer = event.request?.headers?.Referer
  if (event.request?.headers && referer) {
    const sanitized = sanitizeUrl(referer)
    if (sanitized) {
      event.request.headers.Referer = sanitized
    } else {
      delete event.request.headers.Referer
    }
  }

  if (event.extra?.url) {
    event.extra.url = sanitizeUrl(event.extra.url as string)
  }
  // Other extra data, e.g. a captured object, may quote a URL as well.
  if (event.extra) {
    event.extra = sanitizeUrlsInValue(event.extra) as typeof event.extra
  }

  // Remove potentially sensitive tags
  if (event.tags) {
    delete event.tags.url
  }

  // Error messages may quote a URL, e.g. of a failed request.
  if (event.message) {
    event.message = sanitizeUrlsInText(event.message)
  }
  for (const value of event.exception?.values ?? []) {
    if (value.value) {
      value.value = sanitizeUrlsInText(value.value)
    }
    // Some environments report a message-like string as the type.
    if (value.type) {
      value.type = sanitizeUrlsInText(value.type)
    }
    // Frames of the page's inline scripts are located at the page's URL.
    for (const frame of value.stacktrace?.frames ?? []) {
      if (frame.filename && URL_LIKE_PATTERN.test(frame.filename)) {
        frame.filename = sanitizeUrl(frame.filename)
      }
      if (frame.abs_path && URL_LIKE_PATTERN.test(frame.abs_path)) {
        frame.abs_path = sanitizeUrl(frame.abs_path)
      }
    }
  }

  return event
}

// Initialize Sentry with conditional logic
export async function initSentry(): Promise<void> {
  if (isDebug) {
    // console.log("Sentry initialization skipped (debug build)")
    return
  }

  // Follow the setting even while reporting is off, so that turning it back
  // on takes effect without reloading this context. Registered before the
  // read, so that a change made during the read is not missed.
  followReportingSetting()
  const changesBeforeRead = settingChanges

  let userSettings: UserSettings | undefined
  let privacy: PrivacySettings | undefined
  try {
    ;({ userSettings, privacy } = await readSettings())
  } catch (error) {
    // Fail closed: without the settings, the user's choice is unknown.
    console.warn("Failed to read user settings for Sentry:", error)
    return
  }

  // A change seen during the read is newer than the settings read.
  const allowed =
    settingChanges === changesBeforeRead
      ? isErrorReportAllowedIn(privacy)
      : reportingAllowed
  if (!allowed) {
    // console.log("Sentry initialization skipped (reporting turned off)")
    sentryScope = null
    return
  }

  const shouldSkip = shouldSkipSentryForCurrentPage(userSettings)
  if (shouldSkip) {
    // console.log("Sentry initialization skipped (pageRule disabled)")
    sentryScope = null
    return
  }

  if (isInitialized()) {
    // console.log("Sentry already initialized")
    return
  }

  try {
    // Filter integrations that use global variables
    const integrations = getDefaultIntegrations({}).filter(
      (defaultIntegration) => {
        return !["BrowserApiErrors", "Breadcrumbs", "GlobalHandlers"].includes(
          defaultIntegration.name,
        )
      },
    )

    const client = new BrowserClient({
      dsn: VITE_SENTRY_DSN,
      transport: makeFetchTransport,
      stackParser: defaultStackParser,
      integrations: integrations,
      beforeSend: customBeforeSend,
    })

    const scope = new Scope()
    scope.setClient(client)

    client.init()
    sentryScope = scope
    reportingAllowed = true

    self.addEventListener("error", (event) => {
      // console.debug("Service Worker error:", event.error)
      if (event.error != null) {
        Sentry.captureException(event.error as Error)
      }
    })

    self.addEventListener("unhandledrejection", (event) => {
      // console.debug("Service Worker unhandled rejection:", event.reason)
      if (event.reason != null) {
        Sentry.captureException(event.reason as Error)
      }
    })

    // console.log("Sentry initialized successfully")
  } catch (error) {
    console.error("Failed to initialize Sentry:", error)
  }
}

// Export Sentry instance for use throughout the application
export const Sentry = {
  captureException: (error: unknown) => {
    if (sentryScope && reportingAllowed && error != null) {
      sentryScope.captureException(error)
    }
  },
}

export const TestUtils = {
  // Test utility function to reset Sentry state
  reset: () => {
    sentryScope = null
    reportingAllowed = false
    followingSetting = false
    settingChanges = 0
  },
  // Test utility function to check if Sentry is initialized
  isInitialized,
  sanitizeUrl,
  customBeforeSend,
}

export { ErrorBoundary } from "./ErrorBoundary"
