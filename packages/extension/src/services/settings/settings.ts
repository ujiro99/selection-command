import { Storage } from "@/services/storage"
import { STORAGE_KEY } from "@/services/storage/const"
import DefaultSettings, {
  DefaultCommands,
  getDefaultCommands,
  PopupPlacement,
  COMMAND_SEARCH_ID,
} from "../option/defaultSettings"
import {
  OPTION_FOLDER,
  VERSION,
  LINK_COMMAND_STARTUP_METHOD,
  KEYBOARD,
  LINK_COMMAND_ENABLED,
  SIDE,
  ALIGN,
} from "@/const"
import type {
  SettingsType,
  UserSettings,
  Version,
  Command,
  Star,
  UserStats,
  ShortcutSettings,
  Caches,
} from "@/types"
import {
  isBase64,
  isEmpty,
  versionDiff,
  VersionDiff,
  generateId,
} from "@/lib/utils"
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
    // User Settings
    let data = await Storage.get<SettingsType>(STORAGE_KEY.USER)

    // Commands
    const commands = await Storage.getCommands()
    if (commands.length > 0) {
      data.commands = commands
    }

    // Stars
    data.stars = await Storage.get<Star[]>(LOCAL_STORAGE_KEY.STARS)

    // UserStats
    const userStats = await Storage.get<UserStats>(STORAGE_KEY.USER_STATS)
    data = { ...data, ...userStats }

    // Shortcuts
    data.shortcuts = await Storage.get<ShortcutSettings>(STORAGE_KEY.SHORTCUTS)

    data = await migrate(data)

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

  set: async (data: SettingsType, serviceWorker = false): Promise<boolean> => {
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

    // Remove UserStats, stars and shortcuts from data
    const {
      commandExecutionCount,
      hasShownReviewRequest,
      hasDismissedPromptHistoryBanner,
      hasShownHubShareToast,
      hasShownOnboarding,
      stars,
      ...restData
    } = data

    const userStats: UserStats = {
      commandExecutionCount,
      hasShownReviewRequest,
      hasDismissedPromptHistoryBanner,
      hasShownHubShareToast,
      hasShownOnboarding,
    }

    ps.push(Storage.set<UserStats>(STORAGE_KEY.USER_STATS, userStats))
    ps.push(
      Storage.set<ShortcutSettings>(STORAGE_KEY.SHORTCUTS, data.shortcuts),
    )
    restData.shortcuts = { shortcuts: [] }
    ps.push(Storage.set<UserSettings>(STORAGE_KEY.USER, restData))

    // Set Stars and Caches
    ps.push(Storage.set<Star[]>(LOCAL_STORAGE_KEY.STARS, stars))
    ps.push(Storage.set(LOCAL_STORAGE_KEY.CACHES, caches))

    await Promise.all(ps)

    // Cache the icons after the settings are stored, so a slow icon host does
    // not delay storing them. ensureIconsCached reads the caches again before
    // writing, so cache updates made during the downloads are kept.
    if (!serviceWorker) {
      const noCacheUrls = urls.filter(
        (url) => !isEmpty(url) && !isBase64(url) && caches.images[url] == null,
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
    }
    return true
  },

  update: async <T extends keyof SettingsType>(
    key: T,
    updater: (value: SettingsType[T]) => SettingsType[T],
    serviceWorker = false,
  ): Promise<boolean> => {
    const settings = await Settings.get()
    const updatedSettings = {
      ...settings,
      [key]: updater(settings[key]),
    }
    return Settings.set(updatedSettings, serviceWorker)
  },

  /**
   * Update one of the user stats, saving nothing but the user stats.
   * Unlike update, which saves every setting it read, this never saves the
   * defaults read before the settings synced from another device have
   * arrived, e.g. on finishing the onboarding right after install (#619).
   */
  updateUserStats: async <K extends keyof UserStats>(
    key: K,
    updater: (value: UserStats[K]) => UserStats[K],
  ): Promise<void> => {
    const stats = await Storage.get<UserStats>(STORAGE_KEY.USER_STATS)
    await Storage.set<UserStats>(STORAGE_KEY.USER_STATS, {
      ...stats,
      [key]: updater(stats?.[key]),
    })
  },

  /**
   * Save the stars, which are kept in chrome.storage.local. Unlike set, this
   * saves nothing to chrome.storage.sync (#619).
   */
  setStars: async (stars: Star[]): Promise<void> => {
    await Storage.set<Star[]>(LOCAL_STORAGE_KEY.STARS, stars)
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
  },

  /**
   * Installs from before the settings were saved on install may have no
   * settings saved, and would read the defaults for new installs. Save their
   * settings so that they keep the behavior they had before: following the
   * browser zoom, and starting Link Preview with Shift+click (#542).
   * Installs since #619 save nothing on install either, but they record the
   * version they were installed with, so they keep the defaults.
   */
  saveForExistingInstall: async (): Promise<void> => {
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
  },

  /**
   * Reset the settings to the defaults.
   * @param keep Values that survive the reset (e.g. the user's choice on
   *   sending usage data).
   */
  reset: async (keep: Partial<UserSettings> = {}) => {
    await Storage.set(STORAGE_KEY.USER, { ...DefaultSettings, ...keep })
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
   * defaults would reset that other device too, including the user's choice
   * on sending usage data (#619). Reading a key not saved yet gives its
   * default, so the defaults need no saving; the settings are saved the
   * first time the user changes them.
   * Records the installed version in chrome.storage.local instead, which
   * tells this install from the installs that have no settings saved
   * because they predate saving the settings on install (#542).
   * @returns Whether settings synced from another device were found.
   */
  initForInstall: async (): Promise<boolean> => {
    await Storage.set(LOCAL_STORAGE_KEY.INSTALLED_VERSION, VERSION)
    const found = await Promise.all([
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

export const migrate = async (data: SettingsType): Promise<SettingsType> => {
  const currentVersion = data.settingVersion

  if (versionDiff(currentVersion, "0.10.0") === VersionDiff.Old) {
    data = await migrate0_10_0(data)
  }
  if (versionDiff(currentVersion, "0.10.3") === VersionDiff.Old) {
    data = migrate0_10_3(data)
  }
  if (versionDiff(currentVersion, "0.11.3") === VersionDiff.Old) {
    data = migrate0_11_3(data)
  }
  if (versionDiff(currentVersion, "0.11.5") === VersionDiff.Old) {
    data = migrate0_11_5(data)
  }
  if (versionDiff(currentVersion, "0.11.9") === VersionDiff.Old) {
    data = migrate0_11_9(data)
  }
  if (versionDiff(currentVersion, "0.14.3") === VersionDiff.Old) {
    data = migrate0_14_3(data)
  }
  if (versionDiff(currentVersion, "0.15.1") === VersionDiff.Old) {
    data = migrate0_15_1(data)
  }
  if (versionDiff(currentVersion, "1.1.0") === VersionDiff.Old) {
    data = migrate1_1_0(data)
  }

  data.settingVersion = VERSION as Version
  return data
}

const migrate0_10_0 = async (data: SettingsType): Promise<SettingsType> => {
  // Add a link command if not exists.
  const linkCommands = data.commands.filter(isLinkCommand)
  if (linkCommands.length === 0) {
    const defaultLinkCommand = DefaultCommands.find(isLinkCommand)
    if (defaultLinkCommand != null) {
      data.commands.push(defaultLinkCommand)
      await Storage.setCommands(data.commands)
      console.debug("migrate 0.10.0 link command")
    }
  }
  return data
}

const migrate0_10_3 = (data: SettingsType): SettingsType => {
  // Add a linkCommand if not exists.
  if (data.linkCommand == null) {
    data.linkCommand = DefaultSettings.linkCommand
    console.debug("migrate 0.10.3 link command")
  }
  if (data.linkCommand.enabled == null) {
    data.linkCommand.enabled = DefaultSettings.linkCommand.enabled
    console.debug("migrate 0.10.3 link command enabled")
  }
  return data
}

const migrate0_11_3 = (data: SettingsType): SettingsType => {
  // 1. Add linkCommand.startUpMethod if not exists.
  if (data.linkCommand.startupMethod == null) {
    data.linkCommand.startupMethod = DefaultSettings.linkCommand.startupMethod
  }

  // 2. Move threshold to linkCommand.startUpMethod
  data.linkCommand.startupMethod = {
    ...data.linkCommand.startupMethod,
    threshold: (data.linkCommand as any).threshold,
  }
  delete (data.linkCommand as any).threshold

  // 3. Change startUpMethod to drag if linkCommand is enabled.
  if (data.linkCommand.enabled) {
    data.linkCommand.startupMethod.method = LINK_COMMAND_STARTUP_METHOD.DRAG
  }
  return data
}

const migrate0_11_5 = (data: SettingsType): SettingsType => {
  // 1. Convert id of comamnds to uuid
  data.commands = data.commands.map((c) => {
    if (c.id.length === 36) return c
    c.id =
      DefaultCommands.find((dc) => dc.title === c.title)?.id ?? generateId()
    return c
  })

  // 2. PageRule: Set default value of linkCommandEnabled.
  data.pageRules = data.pageRules.map((pr) => {
    if (pr.linkCommandEnabled == null) {
      pr.linkCommandEnabled = LINK_COMMAND_ENABLED.INHERIT
    }
    return pr
  })

  return data
}

const migrate0_11_9 = (data: SettingsType): SettingsType => {
  // 1. Convert POPUP_PLACEMENT to PopupPlacement
  if (data.popupPlacement != null && typeof data.popupPlacement === "string") {
    const [oldSide, oldAlign] = (data.popupPlacement as string).split("-")
    data.popupPlacement = {
      ...PopupPlacement,
      side: oldSide as SIDE,
      align: (oldAlign as ALIGN) ?? ALIGN.center,
    }
  }

  // 2. Convert POPUP_PLACEMENT to PopupPlacement as PageRules
  if (data.pageRules != null && Array.isArray(data.pageRules)) {
    data.pageRules = data.pageRules.map((pr) => {
      if (pr.popupPlacement != null && typeof pr.popupPlacement === "string") {
        const [oldSide, oldAlign] = (pr.popupPlacement as string).split("-")
        pr.popupPlacement = {
          ...PopupPlacement,
          side: oldSide as SIDE,
          align: (oldAlign as ALIGN) ?? ALIGN.center,
        }
      }
      return pr
    })
  }

  return data
}

const migrate0_14_3 = (data: SettingsType): SettingsType => {
  // Add windowOption if not exists
  if (data.windowOption == null) {
    data.windowOption = DefaultSettings.windowOption
    console.debug("migrate 0.14.3: added windowOption")
  }
  return data
}

const migrate0_15_1 = (data: SettingsType): SettingsType => {
  // Add linkCommand.sidePanelAutoHide if not exists
  if (data.linkCommand != null && data.linkCommand.sidePanelAutoHide == null) {
    data.linkCommand.sidePanelAutoHide =
      DefaultSettings.linkCommand.sidePanelAutoHide
    console.debug("migrate 0.15.1: added linkCommand.sidePanelAutoHide")
  }
  return data
}

const migrate1_1_0 = (data: SettingsType): SettingsType => {
  // Add the "Search Commands on Hub" command if not exists.
  const hasCommandSearch = data.commands.some((c) => c.id === COMMAND_SEARCH_ID)
  if (!hasCommandSearch) {
    const defaultCommand = getDefaultCommands(getUILanguage()).find(
      (c) => c.id === COMMAND_SEARCH_ID,
    )
    if (defaultCommand != null) {
      data.commands.push(defaultCommand)
      console.debug("migrate 1.1.0: added command search")
    }
  }
  // Add startupMethod.keepMenuOpenOnFocusChange if not exists
  if (
    data.startupMethod != null &&
    data.startupMethod.keepMenuOpenOnFocusChange == null
  ) {
    data.startupMethod.keepMenuOpenOnFocusChange =
      DefaultSettings.startupMethod.keepMenuOpenOnFocusChange
    console.debug(
      "migrate 1.1.0: added startupMethod.keepMenuOpenOnFocusChange",
    )
  }
  return data
}
