import { readUserSettings } from "@/services/storage/readUserSettings"
import { Storage } from "@/services/storage"
import { STORAGE_KEY } from "@/services/storage/const"
import DefaultSettings, {
  DefaultCommands,
  getDefaultCommands,
} from "../option/defaultSettings"
import { OPTION_FOLDER, VERSION } from "@/const"
import { migrate } from "./migration"
import type {
  SettingsType,
  UserSettings,
  Command,
  UserStats,
  ShortcutSettings,
  Caches,
} from "@/types"
import { isEmpty } from "@/lib/utils"
import { isDataUrl } from "@/lib/dataUrl"
import { isLinkCommand } from "@/lib/commandGuards"
import { ensureIconsCached } from "@/services/iconCache"
import { OptionSettings } from "@/services/option/optionSettings"
import { LOCAL_STORAGE_KEY } from "../storage"
import { getUILanguage } from "@/services/i18n"

/**
 * Settings.set resolves after the icons are cached, so a slow host must not
 * hold it.
 */
const SAVE_ICON_TIMEOUT_MS = 3_000

const callbacks = [] as (() => void)[]

Storage.addListener(STORAGE_KEY.USER, async () => {
  callbacks.forEach((cb) => cb())
})

Storage.addCommandListener(async () => {
  callbacks.forEach((cb) => cb())
})

export const Settings = {
  get: async (excludeOptions = false): Promise<SettingsType> => {
    const { settings } = await readUserSettings(Storage, true)
    const userStats = await Storage.get<UserStats>(STORAGE_KEY.USER_STATS)
    const data = await migrate(
      { ...settings, ...userStats },
      { persistCommands: true },
    )

    data.folders = data.folders.filter((folder) => !!folder.title)
    if (!excludeOptions) {
      // Remove once to avoid duplication.
      removeOptionSettings(data)
      // Add option settings
      data.commands.push(...OptionSettings.commands)
      data.folders.push(OptionSettings.folder)
    }
    return data
  },

  set: async (data: SettingsType): Promise<boolean> => {
    // Promises
    const ps = [] as Promise<any>[]

    // remove unused caches
    const urls = Settings.getUrls(data)
    const caches = await Storage.get<Caches>(LOCAL_STORAGE_KEY.CACHES)
    for (const key in caches.images) {
      if (!urls.includes(key)) {
        console.debug("remove unused cache", key)
        delete caches.images[key]
      }
    }

    // Restore a link command if not exists.
    const linkCommands = data.commands.filter(isLinkCommand)
    if (linkCommands.length === 0) {
      const defaultLinkCommand = DefaultCommands.find(isLinkCommand)
      if (defaultLinkCommand != null) {
        data.commands.push(defaultLinkCommand)
      }
    }

    // Set Commands
    removeOptionSettings(data)
    ps.push(Storage.setCommands(data.commands))
    data.commands = []

    // Remove UserStats and shortcuts from data
    const {
      commandExecutionCount,
      hasShownReviewRequest,
      hasDismissedPromptHistoryBanner,
      hasShownHubShareToast,
      hasShownOnboarding,
      hasShownCommandAddHint,
      ...restData
    } = data

    const userStats: UserStats = {
      commandExecutionCount,
      hasShownReviewRequest,
      hasDismissedPromptHistoryBanner,
      hasShownHubShareToast,
      hasShownOnboarding,
      hasShownCommandAddHint,
    }

    ps.push(Storage.set<UserStats>(STORAGE_KEY.USER_STATS, userStats))
    ps.push(
      Storage.set<ShortcutSettings>(STORAGE_KEY.SHORTCUTS, data.shortcuts),
    )
    restData.shortcuts = { shortcuts: [] }
    ps.push(Storage.set<UserSettings>(STORAGE_KEY.USER, restData))

    // Set Caches
    ps.push(Storage.set(LOCAL_STORAGE_KEY.CACHES, caches))

    await Promise.all(ps)

    // Cache the icons after the settings are stored, so a slow icon host does
    // not delay storing them. ensureIconsCached reads the caches again before
    // writing, so cache updates made during the downloads are kept.
    const noCacheUrls = urls.filter(
      (url) => !isEmpty(url) && !isDataUrl(url) && caches.images[url] == null,
    )
    if (noCacheUrls.length > 0) {
      // The settings are already stored, so a failure here (e.g. the storage
      // quota) must not be reported as a failure to save them.
      try {
        await ensureIconsCached(noCacheUrls, SAVE_ICON_TIMEOUT_MS)
      } catch (e) {
        console.warn("Failed to cache the icons", e)
      }
    }
    return true
  },

  /**
   * Update one of the user stats, saving nothing but the user stats.
   * Unlike set, which saves every setting it read, this never saves the
   * defaults read before the settings synced from another device have
   * arrived, e.g. on finishing the onboarding right after install (#619).
   */
  updateUserStats: async <K extends keyof UserStats>(
    key: K,
    updater: (value: UserStats[K]) => UserStats[K],
  ): Promise<boolean> => {
    return Storage.update<UserStats>(STORAGE_KEY.USER_STATS, (stats) => ({
      ...stats,
      [key]: updater(stats?.[key]),
    }))
  },

  addCommands: async (commands: Command[]): Promise<boolean> => {
    const current = await Storage.getCommands()
    const newCommands = [...current, ...commands]
    await Storage.setCommands(newCommands)
    return true
  },

  updateCommands: async (commands: Command[]): Promise<boolean> => {
    await Storage.updateCommands(commands)
    return true
  },

  updateCommandId: async (oldId: string, newId: string): Promise<void> => {
    const commands = await Storage.getCommands()
    await Storage.setCommands(
      commands.map((c) => (c.id === oldId ? { ...c, id: newId } : c)),
    )
    const shortcuts = await Storage.get<ShortcutSettings>(STORAGE_KEY.SHORTCUTS)
    await Storage.set<ShortcutSettings>(STORAGE_KEY.SHORTCUTS, {
      ...shortcuts,
      shortcuts: (shortcuts?.shortcuts ?? []).map((s) =>
        s.commandId === oldId ? { ...s, commandId: newId } : s,
      ),
    })
    const user = await Storage.get<UserSettings>(STORAGE_KEY.USER)
    if (user?.instantCommand?.commandId === oldId) {
      await Storage.set<UserSettings>(STORAGE_KEY.USER, {
        ...user,
        instantCommand: { ...user.instantCommand, commandId: newId },
      })
    }
  },

  /**
   * Reset the settings to the defaults. The privacy choices are saved apart
   * from the settings, so they are kept.
   */
  reset: async () => {
    await Storage.set(STORAGE_KEY.USER, DefaultSettings)
    await Storage.setCommands(getDefaultCommands(getUILanguage()))
    await Storage.set<ShortcutSettings>(
      STORAGE_KEY.SHORTCUTS,
      DefaultSettings.shortcuts,
    )
  },

  /**
   * Initialize on install without saving anything to chrome.storage.sync.
   * The settings of the same Google account on another device may already
   * be there, or arrive later, and the last write wins there: saving the
   * defaults would reset that other device too (#619). Reading a key not
   * saved yet gives its default, so the defaults need no saving; the
   * settings are saved the first time the user changes them.
   * Records the installed version in chrome.storage.local instead, which
   * tells this install from the installs that have no settings saved
   * because they predate saving the settings on install (#542).
   * @returns Whether settings synced from another device were found.
   */
  initForInstall: async (): Promise<boolean> => {
    const [, ...found] = await Promise.all([
      Storage.set(LOCAL_STORAGE_KEY.INSTALLED_VERSION, VERSION),
      Storage.has(STORAGE_KEY.USER),
      Storage.hasSyncCommands(),
      Storage.has(STORAGE_KEY.SHORTCUTS),
    ])
    return found.some((has) => has)
  },

  addChangedListener: (callback: () => void) => {
    callbacks.push(callback)
  },

  removeChangedListener: (callback: () => void) => {
    const idx = callbacks.indexOf(callback)
    if (idx !== -1) callbacks.splice(idx, 1)
  },

  getUrls: (settings: SettingsType): string[] => {
    const iconUrls = settings.commands.map((c) => c.iconUrl)
    const folderIconUrls = settings.folders.map((f) => f.iconUrl)
    const optionIconUrls = OptionSettings.commands.map((c) => c.iconUrl)
    return [
      ...iconUrls,
      ...folderIconUrls,
      ...optionIconUrls,
      OptionSettings.folder.iconUrl,
    ] as string[]
  },
}

const removeOptionSettings = (data: SettingsType): void => {
  data.commands = data.commands.filter(
    (c) => c?.parentFolderId !== OPTION_FOLDER,
  )
  data.folders = data.folders.filter((f) => f.id !== OPTION_FOLDER)
}
