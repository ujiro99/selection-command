import type {
  Command,
  CommandFolder,
  ShortcutSettings,
  UserSettings,
  Version,
} from "@/types"
import { VERSION } from "@/const"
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
  folders: CommandFolder[]
  /** Missing in backups created before the settings were backed up. */
  settings?: BackupSettings
}

export type RestoredBackup = {
  commands: Command[]
  folders: CommandFolder[]
  settings?: BackupSettings
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value != null && typeof value === "object" && !Array.isArray(value)

/**
 * Read the user settings other than commands and folders from storage.
 * Read directly from storage to avoid a circular dependency on Settings.
 */
const loadBackupSettings = async (
  userSettings: Partial<UserSettings> | undefined,
): Promise<BackupSettings | undefined> => {
  if (!isObject(userSettings)) return undefined
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { commands, folders, ...settings } = userSettings
  const shortcuts = await BaseStorage.get<ShortcutSettings>(
    STORAGE_KEY.SHORTCUTS,
  )
  return {
    ...settings,
    ...(shortcuts ? { shortcuts } : {}),
  } as BackupSettings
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
      const commandStorage = new CommandStorage()
      const commands = await commandStorage.loadCommands()

      // Get settings directly from storage to avoid circular dependency
      const userSettings = await BaseStorage.get<Partial<UserSettings>>(
        STORAGE_KEY.USER,
      )
      const folders = userSettings?.folders || []

      if (commands.length === 0 && folders.length === 0) {
        console.debug("No commands or folders to backup")
        return
      }

      const backup: BackupData = {
        version: this.VERSION,
        timestamp: Date.now(),
        commands: commands,
        folders: folders,
        settings: await loadBackupSettings(userSettings),
      }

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
      const backup = await BaseStorage.get<BackupData>(this.BACKUP_KEY)

      if (backup && backup.timestamp && Array.isArray(backup.commands)) {
        return {
          version: backup.version,
          timestamp: backup.timestamp,
          commands: backup.commands,
          folders: Array.isArray(backup.folders) ? backup.folders : [],
          settings: isObject(backup.settings) ? backup.settings : undefined,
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

      return {
        commands: backup.commands || [],
        folders: backup.folders || [],
        settings: backup.settings,
      }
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
