import { ONBOARDING_PAGE_PATH, NEW_HUB_URL, SCREEN, VERSION } from "@/const"
import type { PrivacySettings } from "@/types"
import { Settings } from "@/services/settings/settings"
import { restoreRemovedSyncData } from "@/services/settings/syncRestore"
import { syncAiPromptFavicons } from "@/services/aiPromptFaviconSync"
import { ContextMenu } from "@/services/contextMenus"
import {
  ANALYTICS_EVENTS,
  sendEvent,
  getOrCreateClientId,
  isAnalyticsEnabled,
  getBrowserEnvironmentParams,
  toErrorMessageParam,
} from "@/services/analytics"
import { isAnalyticsAllowedIn } from "@/services/analyticsSetting"
import { Storage, STORAGE_KEY, LOCAL_STORAGE_KEY } from "@/services/storage"
import { getInstallEnvironmentParams } from "@/services/installEnvironment"
import { ensureOnboardingAssignment } from "@/services/experiments"
import { openWhatsNewTab } from "@/services/whatsNew"
import { migrateOnUpdate } from "@/services/settings/migrateOnUpdate"
import { getHubLocale } from "@/services/hubShare"
import {
  checkAndPerformDailyBackup,
  checkAndPerformWeeklyBackup,
  checkAndPerformLegacyBackup,
} from "@/services/storage/backupCheck"

// Number of open browser windows, or -1 if it cannot be determined. A tab
// cannot be created while no window is open (#479).
const getWindowCount = async (): Promise<number> => {
  try {
    return (await chrome.windows.getAll()).length
  } catch {
    return -1
  }
}

// Let content scripts read and write chrome.storage.session. Until this is
// applied they get "Access to storage is not allowed from this context".
// The level does not outlive the browser session, and neither onInstalled
// nor onStartup fires when the extension is re-enabled, so it is applied
// every time the service worker starts.
// Never throws, so callers may run it without awaiting.
export const allowSessionStorageInContentScripts = async (): Promise<void> => {
  try {
    await chrome.storage.session.setAccessLevel({
      accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS",
    })
  } catch (error) {
    console.error("Failed to set the session storage access level:", error)
  }
}

// Follow the favicon changes of the AI services
const syncAiPromptFaviconsSafely = async () => {
  try {
    await syncAiPromptFavicons()
  } catch (error) {
    console.error("Failed to sync the AI prompt favicons:", error)
  }
}

// Open the onboarding page and report the result, so installs that never
// send onboarding_start can be told apart from ones whose tab was never
// created (#479).
const openOnboardingTab = async () => {
  try {
    await chrome.tabs.create({ url: ONBOARDING_PAGE_PATH })
    sendEvent(
      ANALYTICS_EVENTS.ONBOARDING_TAB_OPENED,
      { success: "true" },
      SCREEN.SERVICE_WORKER,
    )
  } catch (error) {
    console.error("Failed to open onboarding tab:", error)
    sendEvent(
      ANALYTICS_EVENTS.ONBOARDING_TAB_OPENED,
      { success: "false", error_message: toErrorMessageParam(error) },
      SCREEN.SERVICE_WORKER,
    )
  }
}

/**
 * Set the uninstall survey URL. While usage data is allowed, it carries the
 * client_id for analysis, and the version for the `uninstall` event the Hub
 * sends on our behalf (selection-command-hub#275). Once the user turns usage
 * data off, neither is sent (selection-command-hub#393).
 * The URL carries the Hub locale, so the Hub opens the survey without
 * redirecting to a localized path (#607). It is resolved only when the URL
 * is set, so a change of the browser language takes effect on the next
 * update or change of the usage data setting.
 * Never throws, so a failure here (e.g. storage quota error) does not skip
 * the steps that follow.
 */
const applyUninstallUrl = async (): Promise<void> => {
  const uninstallUrl = `${NEW_HUB_URL}/${getHubLocale()}/uninstall`
  try {
    if (await isAnalyticsEnabled()) {
      const clientId = await getOrCreateClientId()
      await chrome.runtime.setUninstallURL(
        `${uninstallUrl}?client_id=${clientId}&v=${VERSION}`,
      )
      return
    }
  } catch (error) {
    console.error("Failed to set uninstall URL with client_id:", error)
  }
  try {
    await chrome.runtime.setUninstallURL(uninstallUrl)
  } catch (error) {
    console.error("Failed to set uninstall URL:", error)
  }
}

// Serializes the updates. Each update reads the setting and then awaits the
// client_id, so two overlapping updates (e.g. the setting turned on and then
// off right away) could otherwise finish out of order and leave the install
// ID on the URL after the user turned usage data off.
let uninstallUrlUpdate: Promise<void> = Promise.resolve()

const updateUninstallUrl = (): Promise<void> => {
  // applyUninstallUrl never rejects, so the chain keeps running.
  uninstallUrlUpdate = uninstallUrlUpdate.then(applyUninstallUrl)
  return uninstallUrlUpdate
}

// Follow the usage data setting, including changes synced from another
// device, so the uninstall URL never carries the install ID once turned off.
const onPrivacySettingsChanged = (
  newVal: PrivacySettings | undefined,
  oldVal: PrivacySettings | undefined,
) => {
  if (isAnalyticsAllowedIn(newVal) === isAnalyticsAllowedIn(oldVal)) return
  void updateUninstallUrl()
}

// Save when the extension was installed on this device. Never rejects: the
// time is only used for analytics.
const saveInstalledAt = async (): Promise<void> => {
  try {
    await Storage.set(LOCAL_STORAGE_KEY.INSTALLED_AT, Date.now())
  } catch (error) {
    console.error("Failed to save the install time:", error)
  }
}

const onInstalled = async (details: chrome.runtime.InstalledDetails) => {
  const isInstall = details.reason === chrome.runtime.OnInstalledReason.INSTALL
  // Last step reached, reported as install_init_error if the initialization
  // throws on install. Steps that catch their own errors (client_id,
  // onboarding assignment and tab, uninstall URL, backups) never surface
  // here, so everything after the context menu is reported as "post_init".
  let stage = "settings_reset"
  try {
    if (isInstall) {
      // Settle the client_id before anything can report an event. Otherwise
      // this worker and the onboarding page may each generate their own id
      // and split one install into two GA4 clients (#479).
      let clientIdReady = true
      try {
        await getOrCreateClientId()
      } catch (error) {
        clientIdReady = false
        console.error("Failed to create client_id:", error)
      }

      // Lets the options page report how long after the install it is used.
      await saveInstalledAt()

      // Counted alongside the initialization so it does not delay the tab.
      const windowCount = getWindowCount()
      // Signals to tell automated installs apart (#550). Never rejects.
      const installEnvironment = getInstallEnvironmentParams()

      // Saves nothing to sync, so that the settings synced from another
      // device of the same account are never overwritten, even those that
      // arrive after the install (#619).
      const hasSyncedSettings = await Settings.initForInstall()
      sendEvent(
        ANALYTICS_EVENTS.INSTALLED,
        {
          ...getBrowserEnvironmentParams(),
          // Overrides is_webdriver, which the worker itself cannot read.
          ...(await installEnvironment),
          window_count: await windowCount,
          // "false" means the onboarding page may report under another id.
          client_id_ready: String(clientIdReady),
          // "true" for an install that took over the settings of another
          // device, i.e. not the user's first install.
          has_synced_settings: String(hasSyncedSettings),
        },
        SCREEN.SERVICE_WORKER,
      )
      // Assign the onboarding A/B variant before the tab is created, so the
      // page can render its first frame from storage without fetching the
      // remote config itself. A failure here must never block onboarding -
      // the page assigns on its own if no assignment is stored yet.
      try {
        await ensureOnboardingAssignment()
      } catch (error) {
        console.error("Failed to assign onboarding variant:", error)
      }
      await openOnboardingTab()
    }

    if (details.reason === chrome.runtime.OnInstalledReason.UPDATE) {
      await migrateOnUpdate()
      // Tell the user what changed in this version. Not awaited, so a slow
      // tab creation (e.g. no window yet) never delays the context menu
      // setup below. Never rejects.
      void openWhatsNewTab(details.previousVersion)
    }

    stage = "context_menu"
    await ContextMenu.init()

    stage = "post_init"
    if (
      details.reason === chrome.runtime.OnInstalledReason.INSTALL ||
      details.reason === chrome.runtime.OnInstalledReason.UPDATE
    ) {
      await updateUninstallUrl()
    }

    // Check for daily and weekly backups. They write separate keys, so they
    // can run in parallel.
    await Promise.all([
      checkAndPerformDailyBackup(),
      checkAndPerformWeeklyBackup(),
    ])

    if (details.reason === chrome.runtime.OnInstalledReason.UPDATE) {
      await syncAiPromptFaviconsSafely()
    }
  } catch (error) {
    console.error("Error during onInstalled initialization:", error)
    if (isInstall) {
      sendEvent(
        ANALYTICS_EVENTS.INSTALL_INIT_ERROR,
        { stage, error_message: toErrorMessageParam(error) },
        SCREEN.SERVICE_WORKER,
      )
    }
  }
}

const onStartup = () => {
  console.debug("Service worker started")

  // Check for daily backup on browser startup
  void checkAndPerformDailyBackup()

  // Check for weekly backup on browser startup
  void checkAndPerformWeeklyBackup()

  // Check for legacy backup on startup
  void checkAndPerformLegacyBackup()

  void syncAiPromptFaviconsSafely()
}

/**
 * Register the install and startup listeners, and let content scripts use
 * the session storage.
 * Must be called synchronously while the service worker starts.
 */
// Save back the settings removed by uninstalling the extension on another
// device of the same account (#651). Never rejects.
const onSyncChanged = async (
  changes: Record<string, chrome.storage.StorageChange>,
) => {
  try {
    const restored = await restoreRemovedSyncData(changes)
    if (restored === 0) return
    // Sent after the settings are back, so it follows the restored choice
    // on sending usage data.
    sendEvent(
      ANALYTICS_EVENTS.SYNC_DATA_RESTORED,
      { key_count: restored },
      SCREEN.SERVICE_WORKER,
    )
  } catch (error) {
    console.error("Failed to restore the settings removed from sync:", error)
  }
}

const onStorageChanged = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: chrome.storage.AreaName,
) => {
  if (areaName !== "sync") return
  void onSyncChanged(changes)
}

export const registerLifecycleListeners = (): void => {
  chrome.runtime.onInstalled.addListener(onInstalled)
  chrome.runtime.onStartup.addListener(onStartup)
  // Registered here, so that a removal synced while the worker is stopped
  // wakes it up.
  chrome.storage.onChanged.addListener(onStorageChanged)
  Storage.addListener<PrivacySettings | undefined>(
    STORAGE_KEY.PRIVACY,
    onPrivacySettingsChanged,
  )
}
