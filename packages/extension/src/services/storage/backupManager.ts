import type {
  Command,
  CommandFolder,
  ShortcutSettings,
  UserSettings,
  Version,
} from "@/types"
import { STYLE, VERSION } from "@/const"
import { LOCAL_STORAGE_KEY, STORAGE_KEY } from "./const"
import { BaseStorage } from "./index"
import { CommandStorage } from "@/services/storage/commandStorage"
import { versionDiff, VersionDiff } from "@/lib/utils"

/**
 * User settings kept in a backup besides commands and folders: page rules,
 * styles, link command, etc. The shortcuts are read from their own key.
 */
export type BackupSettings = Omit<UserSettings, "commands" | "folders">

export interface BackupData {
  version: string
  timestamp: number
  commands: Command[]
  /** Absent in older backups. An empty array explicitly clears folders. */
  folders?: CommandFolder[]
  /** Missing in backups created before the settings were backed up. */
  settings?: BackupSettings
}

export type RestoredBackup = Omit<BackupData, "version" | "timestamp">

const isObject = (value: unknown): value is Record<string, unknown> =>
  value != null && typeof value === "object" && !Array.isArray(value)

// Incomplete snapshots must not replace the current settings.
const isBackupSettings = (value: unknown): value is BackupSettings =>
  isObject(value) &&
  typeof value.settingVersion === "string" &&
  /^\d+\.\d+\.\d+$/.test(value.settingVersion) &&
  isObject(value.startupMethod) &&
  typeof value.startupMethod.method === "string" &&
  isObject(value.popupPlacement) &&
  typeof value.popupPlacement.side === "string" &&
  typeof value.popupPlacement.align === "string" &&
  typeof value.popupPlacement.sideOffset === "number" &&
  typeof value.popupPlacement.alignOffset === "number" &&
  isObject(value.linkCommand) &&
  isObject(value.linkCommand.startupMethod) &&
  typeof value.linkCommand.startupMethod.method === "string" &&
  typeof value.linkCommand.enabled === "string" &&
  typeof value.linkCommand.openMode === "string" &&
  typeof value.linkCommand.showIndicator === "boolean" &&
  typeof value.linkCommand.sidePanelAutoHide === "boolean" &&
  Array.isArray(value.pageRules) &&
  value.pageRules.every(
    (rule) => isObject(rule) && typeof rule.urlPattern === "string",
  ) &&
  (value.style === STYLE.HORIZONTAL || value.style === STYLE.VERTICAL) &&
  Array.isArray(value.userStyles) &&
  value.userStyles.every(
    (style) =>
      isObject(style) && typeof style.name === "string" && style.value != null,
  ) &&
  isObject(value.shortcuts) &&
  Array.isArray(value.shortcuts.shortcuts) &&
  value.shortcuts.shortcuts.every(
    (shortcut) =>
      isObject(shortcut) &&
      typeof shortcut.id === "string" &&
      typeof shortcut.commandId === "string",
  ) &&
  isObject(value.windowOption) &&
  typeof value.windowOption.sidePanelAutoHide === "boolean"

/**
 * Build the settings to back up from the stored user settings, which keep
 * their shortcuts under a separate key.
 */
const toBackupSettings = (
  userSettings: UserSettings,
  shortcuts: ShortcutSettings,
): BackupSettings => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { commands, folders, ...settings } = userSettings
  return { ...settings, shortcuts }
}

export abstract class BaseBackupManager {
  protected abstract readonly BACKUP_KEY: LOCAL_STORAGE_KEY
  protected abstract readonly BACKUP_INTERVAL_MS: number
  protected abstract readonly VERSION: string

  async shouldBackup(): Promise<boolean> {
    try {
      const lastBackup = await this.getLastBackupData()
      if (!lastBackup) {
        return true
      }

      const now = Date.now()
      const timeSinceLastBackup = now - lastBackup.timestamp
      return timeSinceLastBackup >= this.BACKUP_INTERVAL_MS
    } catch (error) {
      console.error("Failed to check backup schedule:", error)
      return true
    }
  }

  async performBackup(): Promise<void> {
    try {
      // Read settings directly from storage to avoid circular dependency
      const [commands, userSettings, shortcuts] = await Promise.all([
        new CommandStorage().loadCommands(),
        BaseStorage.get<UserSettings>(STORAGE_KEY.USER),
        BaseStorage.get<ShortcutSettings>(STORAGE_KEY.SHORTCUTS),
      ])
      const folders = userSettings.folders
      const folderCount = folders?.length ?? 0

      if (commands.length === 0 && folderCount === 0) {
        console.debug("No commands or folders to backup")
        return
      }

      const backup: BackupData = {
        version: this.VERSION,
        timestamp: Date.now(),
        commands: commands,
        folders,
        settings: toBackupSettings(userSettings, shortcuts),
      }

      await BaseStorage.set(this.BACKUP_KEY, backup)

      console.debug(
        `${this.VERSION} backup completed: ${commands.length} commands and ${folderCount} folders backed up`,
      )
    } catch (error) {
      console.error(`Failed to perform ${this.VERSION} backup:`, error)
    }
  }

  async getLastBackupData(): Promise<BackupData | null> {
    try {
      const backup = await BaseStorage.get<BackupData>(this.BACKUP_KEY)

      if (backup && backup.timestamp && Array.isArray(backup.commands)) {
        return {
          version: backup.version,
          timestamp: backup.timestamp,
          commands: backup.commands,
          folders: Array.isArray(backup.folders) ? backup.folders : undefined,
          settings: isBackupSettings(backup.settings)
            ? backup.settings
            : undefined,
        }
      }
      return null
    } catch (error) {
      console.error("Failed to get last backup data:", error)
      return null
    }
  }

  async restoreFromBackup(): Promise<RestoredBackup> {
    try {
      const backup = await this.getLastBackupData()
      if (!backup) {
        return { commands: [], folders: [] }
      }

      const { commands, folders, settings } = backup
      return { commands, folders, settings }
    } catch (error) {
      console.error("Failed to restore from backup:", error)
      return { commands: [], folders: [] }
    }
  }

  async getLastBackupDate(): Promise<Date | null> {
    const backup = await this.getLastBackupData()
    return backup ? new Date(backup.timestamp) : null
  }
}

// Daily backup management class
export class DailyBackupManager extends BaseBackupManager {
  protected readonly BACKUP_KEY = LOCAL_STORAGE_KEY.DAILY_COMMANDS_BACKUP
  protected readonly BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000 // 24 hours
  protected readonly VERSION = "daily"
}

// Weekly backup management class
export class WeeklyBackupManager extends BaseBackupManager {
  protected readonly BACKUP_KEY = LOCAL_STORAGE_KEY.WEEKLY_COMMANDS_BACKUP
  protected readonly BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days
  protected readonly VERSION = "weekly"
}

// Legacy backup management class (for migration purposes)
export class LegacyBackupManager extends BaseBackupManager {
  protected readonly BACKUP_KEY = LOCAL_STORAGE_KEY.COMMANDS_BACKUP
  protected readonly BACKUP_INTERVAL_MS = 0 // Never auto-backup (manual only)
  protected readonly VERSION = VERSION

  async shouldBackup(): Promise<boolean> {
    try {
      const lastBackup = await this.getLastBackupData()
      if (!lastBackup) {
        return true
      }
      if (lastBackup.version === "legacy") {
        // If the last backup is from the legacy version, we always backup
        return true
      }
      return (
        versionDiff(this.VERSION as Version, lastBackup.version as Version) ===
        VersionDiff.New
      )
    } catch (error) {
      console.error("Failed to check backup schedule:", error)
      return true
    }
  }
}
