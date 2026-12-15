import { readUserSettings } from "./readUserSettings"
import type { Command, CommandFolder, UserSettings, Version } from "@/types"
import { VERSION } from "@/const"
import { LOCAL_STORAGE_KEY } from "./const"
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

// Only check the migration inputs here. Older snapshots may lack newer fields.
const canMigrateSettings = (value: unknown): boolean =>
  isObject(value) &&
  typeof value.settingVersion === "string" &&
  /^\d+\.\d+\.\d+$/.test(value.settingVersion) &&
  Array.isArray(value.pageRules) &&
  value.pageRules.every(isObject)

type SettingsBackup = Pick<BackupData, "version" | "timestamp"> & {
  settings: UserSettings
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
      const { settings, hasUserSettings } = await readUserSettings({
        get: BaseStorage.get,
        getCommands: () => new CommandStorage().loadCommands(),
      })
      const { commands, folders } = settings

      if (commands.length === 0 && folders.length === 0) {
        console.debug("No commands or folders to backup")
        return
      }

      const metadata = { version: this.VERSION, timestamp: Date.now() }
      const backup: SettingsBackup | BackupData = hasUserSettings
        ? { ...metadata, settings }
        : { ...metadata, commands, folders }

      await BaseStorage.set(this.BACKUP_KEY, backup)

      console.debug(
        `${this.VERSION} backup completed: ${commands.length} commands and ${folders.length} folders backed up`,
      )
    } catch (error) {
      console.error(`Failed to perform ${this.VERSION} backup:`, error)
    }
  }

  async getLastBackupData(): Promise<BackupData | null> {
    try {
      const backup = await BaseStorage.get<BackupData | SettingsBackup>(
        this.BACKUP_KEY,
      )

      if (!backup?.timestamp) return null

      // Normalize both formats to the existing restore and status API.
      if (isObject(backup.settings) && "commands" in backup.settings) {
        const { commands, folders, ...settings } = backup.settings
        if (!Array.isArray(commands)) return null
        return {
          version: backup.version,
          timestamp: backup.timestamp,
          commands,
          folders: Array.isArray(folders) ? folders : undefined,
          settings: canMigrateSettings(settings) ? settings : undefined,
        }
      }
      if ("commands" in backup && Array.isArray(backup.commands)) {
        return {
          version: backup.version,
          timestamp: backup.timestamp,
          commands: backup.commands,
          folders: Array.isArray(backup.folders) ? backup.folders : undefined,
          settings: canMigrateSettings(backup.settings)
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
