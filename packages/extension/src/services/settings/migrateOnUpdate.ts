import { KEYBOARD, LINK_COMMAND_STARTUP_METHOD } from "@/const"
import { removeLegacyAuthSession } from "@/services/hub/serviceWorker"
import { Storage } from "@/services/storage"
import { LOCAL_STORAGE_KEY, STORAGE_KEY } from "@/services/storage/const"
import { Settings } from "./settings"

// Local data is device-specific, so cleanup must run independently of the synced settingVersion.
export const migrateOnUpdate = async (): Promise<void> => {
  try {
    await saveForExistingInstall()
  } catch (error) {
    console.error("Failed to save settings of the existing install:", error)
  }

  // Both cleanups handle their own errors and need not delay menu initialization.
  void removeLegacyAuthSession()
  void removeLegacyStars()
}

/**
 * Installs from before the settings were saved on install may have no
 * settings saved, and would read the defaults for new installs. Save their
 * settings so that they keep the behavior they had before: following the
 * browser zoom, and starting Link Preview with Shift+click (#542).
 * Installs since #619 save nothing on install either, but they record the
 * version they were installed with, so they keep the defaults.
 */
const saveForExistingInstall = async (): Promise<void> => {
  if (await Storage.has(STORAGE_KEY.USER)) return
  if (await Storage.has(LOCAL_STORAGE_KEY.INSTALLED_VERSION)) return
  const settings = await Settings.get()
  await Settings.set(
    {
      ...settings,
      followBrowserZoom: true,
      linkCommand: {
        ...settings.linkCommand,
        startupMethod: {
          ...settings.linkCommand.startupMethod,
          method: LINK_COMMAND_STARTUP_METHOD.KEYBOARD,
          keyboardParam: KEYBOARD.SHIFT,
        },
      },
    },
    true,
  )
}

// Stars moved to the Hub, so the list older versions stored is unused.
const removeLegacyStars = async (): Promise<void> => {
  try {
    await chrome.storage.local.remove([LOCAL_STORAGE_KEY.STARS as string])
  } catch (error) {
    console.error("Failed to remove stars:", error)
  }
}
