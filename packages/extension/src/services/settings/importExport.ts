import { readUserSettings } from "@/services/storage/readUserSettings"
import type { UserSettings, Caches, UserStats } from "@/types"
import { Storage } from "@/services/storage"
import {
  DailyBackupManager,
  WeeklyBackupManager,
  LegacyBackupManager,
} from "@/services/storage/backupManager"
import type {
  BackupData,
  BaseBackupManager,
} from "@/services/storage/backupManager"
import { backupSettingsSchema } from "./backupSettings"
import { migrate } from "@/services/settings/migration"
import { Settings } from "@/services/settings/settings"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { isDataUrl } from "@/lib/dataUrl"
import { isUrl } from "@/lib/url"
import { APP_ID, ROOT_FOLDER } from "@/const"

export type ImportMode = "merge" | "replace"

export type ImportMergeSummary = {
  addedCommands: number
  identicalDuplicates: number
  conflictingIds: string[]
  addedFolders: number
  skippedFolders: number
  remappedFolderRefs: number
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`
  }
  if (value != null && typeof value === "object") {
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}

/**
 * Compute a non-destructive merge of imported commands and folders into the
 * current settings. Preserves current global settings, shortcuts, and ordering;
 * keeps existing items on duplicate IDs and classifies identical vs conflicting.
 */
export function planMergeImport<T extends UserSettings>(
  current: T,
  imported: UserSettings,
): { merged: T; summary: ImportMergeSummary } {
  const existingFolders = Array.isArray(current.folders) ? current.folders : []
  const importedFolders = Array.isArray(imported.folders)
    ? imported.folders
    : []
  const folderIds = new Set(existingFolders.map((f) => f.id))
  const mergedFolders = [...existingFolders]
  let addedFolders = 0
  let skippedFolders = 0
  for (const folder of importedFolders) {
    if (folderIds.has(folder.id)) {
      skippedFolders++
    } else {
      folderIds.add(folder.id)
      mergedFolders.push(folder)
      addedFolders++
    }
  }

  const existingCommands = Array.isArray(current.commands)
    ? current.commands
    : []
  const importedCommands = Array.isArray(imported.commands)
    ? imported.commands
    : []
  const existingById = new Map(existingCommands.map((c) => [c.id, c]))
  const mergedCommands = [...existingCommands]
  let addedCommands = 0
  let identicalDuplicates = 0
  const conflictingIds: string[] = []
  let remappedFolderRefs = 0

  for (const rawCmd of importedCommands) {
    const existing = existingById.get(rawCmd.id)
    if (existing) {
      if (stableStringify(existing) === stableStringify(rawCmd)) {
        identicalDuplicates++
      } else {
        conflictingIds.push(rawCmd.id)
      }
      continue
    }
    const parentFolderId = rawCmd.parentFolderId
    const needsRemap =
      parentFolderId != null &&
      parentFolderId !== "" &&
      parentFolderId !== ROOT_FOLDER &&
      !folderIds.has(parentFolderId)
    const nextCmd = needsRemap
      ? { ...rawCmd, parentFolderId: ROOT_FOLDER }
      : rawCmd
    if (needsRemap) remappedFolderRefs++
    existingById.set(nextCmd.id, nextCmd)
    mergedCommands.push(nextCmd)
    addedCommands++
  }

  return {
    merged: {
      ...current,
      folders: mergedFolders,
      commands: mergedCommands,
    },
    summary: {
      addedCommands,
      identicalDuplicates,
      conflictingIds,
      addedFolders,
      skippedFolders,
      remappedFolderRefs,
    },
  }
}

// Backup type constants
export const BACKUP_TYPES = {
  LEGACY: "legacy",
  DAILY: "daily",
  WEEKLY: "weekly",
} as const

// Backup status constants
export const BACKUP_STATUS = {
  CHECKING: "checking",
  AVAILABLE: "available",
  NONE: "none",
} as const

export type BackupType = (typeof BACKUP_TYPES)[keyof typeof BACKUP_TYPES]
export type BackupStatus = (typeof BACKUP_STATUS)[keyof typeof BACKUP_STATUS]

export type BackupInfo = {
  timestamp: number
  commandCount: number
  folderCount?: number
}

export type BackupEntry = {
  status: BackupStatus
  info: BackupInfo | null
}

export type BackupStatusMap = Record<BackupType, BackupEntry>

// Order used to pick the default backup selection.
const BACKUP_PRIORITY: BackupType[] = [
  BACKUP_TYPES.LEGACY,
  BACKUP_TYPES.DAILY,
  BACKUP_TYPES.WEEKLY,
]

const createBackupStatusMap = (status: BackupStatus): BackupStatusMap => ({
  [BACKUP_TYPES.LEGACY]: { status, info: null },
  [BACKUP_TYPES.DAILY]: { status, info: null },
  [BACKUP_TYPES.WEEKLY]: { status, info: null },
})

export const INITIAL_BACKUP_STATUS: BackupStatusMap = createBackupStatusMap(
  BACKUP_STATUS.CHECKING,
)

export function getTimestamp(date = new Date()): string {
  const year = date.getFullYear()
  const month = (date.getMonth() + 1).toString().padStart(2, "0")
  const day = date.getDate().toString().padStart(2, "0")
  const hours = date.getHours().toString().padStart(2, "0")
  const minutes = date.getMinutes().toString().padStart(2, "0")
  return `${year}${month}${day}_${hours}${minutes}`
}

/**
 * Reset all settings to default.
 */
export async function resetSettings(): Promise<void> {
  await Settings.reset()
}

/**
 * Build the settings data to be exported.
 */
export async function buildExportData(): Promise<UserSettings> {
  const { settings: data } = await readUserSettings(Storage)

  // for back compatibility
  // cache key to image data url
  const caches = (await enhancedSettings.getSection(
    CACHE_SECTIONS.CACHES,
    true,
  )) as Caches
  for (const c of data.commands) {
    if (!c.iconUrl) continue
    if (isDataUrl(c.iconUrl) || isUrl(c.iconUrl)) continue
    if (caches?.images?.[c.iconUrl]) {
      c.iconUrl = caches.images[c.iconUrl]
    }
  }
  return data
}

/**
 * Export settings and download them as a json file.
 */
export async function exportSettings(): Promise<void> {
  const data = await buildExportData()
  const text = JSON.stringify(data, null, 2)
  const blob = new Blob([text], { type: "text/plain" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  document.body.appendChild(a)
  a.download = `${APP_ID}_${getTimestamp()}.json`
  a.href = url
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/**
 * Read a settings json file.
 */
export function readSettingsFile(file: File): Promise<UserSettings> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      if (e.target == null) return
      try {
        resolve(JSON.parse(e.target.result as string))
      } catch (error) {
        reject(error)
      }
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

/**
 * Import settings, keeping the user's local-only states.
 * Defaults to "replace" for existing programmatic callers; the UI defaults to "merge".
 */
export async function previewMergeImport(
  importJson: UserSettings,
): Promise<ImportMergeSummary> {
  const current = await enhancedSettings.get()
  const migratedImport = await prepareImport(importJson, current)
  return planMergeImport(current, migratedImport).summary
}

export async function importSettings(
  importJson: UserSettings,
  mode: ImportMode = "replace",
): Promise<ImportMergeSummary | null> {
  const current = await enhancedSettings.get()
  if (mode === "merge") {
    const migratedImport = await prepareImport(importJson, current)
    const { merged, summary } = planMergeImport(current, migratedImport)
    await Settings.set(merged)
    return summary
  }
  await Settings.set(await prepareImport(importJson, current))
  return null
}

async function prepareImport(importJson: UserSettings, current: UserStats) {
  const {
    commandExecutionCount = 0,
    hasShownReviewRequest = false,
    hasDismissedPromptHistoryBanner = false,
    hasShownHubShareToast = false,
    hasShownOnboarding = false,
  } = current
  return migrate({
    ...importJson,
    commandExecutionCount,
    hasShownReviewRequest,
    hasDismissedPromptHistoryBanner,
    hasShownHubShareToast,
    hasShownOnboarding,
  })
}

const toBackupEntry = (backup: BackupData | null | undefined): BackupEntry => {
  // A backup without commands cannot be restored, so treat it as NONE.
  if (backup && Array.isArray(backup.commands) && backup.commands.length > 0) {
    return {
      status: BACKUP_STATUS.AVAILABLE,
      info: {
        timestamp: backup.timestamp,
        commandCount: backup.commands.length,
        folderCount: Array.isArray(backup.folders) ? backup.folders.length : 0,
      },
    }
  }
  return { status: BACKUP_STATUS.NONE, info: null }
}

/**
 * Check the status of each backup.
 */
export async function checkBackupStatus(): Promise<BackupStatusMap> {
  try {
    const legacyBackup = await new LegacyBackupManager().getLastBackupData()
    const dailyBackup = await new DailyBackupManager().getLastBackupData()
    const weeklyBackup = await new WeeklyBackupManager().getLastBackupData()
    return {
      [BACKUP_TYPES.LEGACY]: toBackupEntry(legacyBackup),
      [BACKUP_TYPES.DAILY]: toBackupEntry(dailyBackup),
      [BACKUP_TYPES.WEEKLY]: toBackupEntry(weeklyBackup),
    }
  } catch (error) {
    console.error("Failed to check backup status:", error)
    return createBackupStatusMap(BACKUP_STATUS.NONE)
  }
}

/**
 * Get the first available backup type, or undefined if none is available.
 */
export function getDefaultBackupType(
  statusMap: BackupStatusMap,
): BackupType | undefined {
  return BACKUP_PRIORITY.find(
    (type) => statusMap[type].status === BACKUP_STATUS.AVAILABLE,
  )
}

export function isCheckingBackups(statusMap: BackupStatusMap): boolean {
  return Object.values(statusMap).every(
    (backup) => backup.status === BACKUP_STATUS.CHECKING,
  )
}

export function hasAvailableBackup(statusMap: BackupStatusMap): boolean {
  return Object.values(statusMap).some(
    (backup) => backup.status === BACKUP_STATUS.AVAILABLE,
  )
}

/**
 * Get available backups, with legacy placed at the bottom.
 */
export function getAvailableBackups(
  statusMap: BackupStatusMap,
): Array<[BackupType, BackupEntry]> {
  return (Object.entries(statusMap) as Array<[BackupType, BackupEntry]>)
    .filter(([, backup]) => backup.status === BACKUP_STATUS.AVAILABLE)
    .sort(([typeA], [typeB]) => {
      if (typeA === BACKUP_TYPES.LEGACY) return 1
      if (typeB === BACKUP_TYPES.LEGACY) return -1
      return 0
    })
}

const createBackupManager = (type: BackupType): BaseBackupManager => {
  switch (type) {
    case BACKUP_TYPES.LEGACY:
      return new LegacyBackupManager()
    case BACKUP_TYPES.DAILY:
      return new DailyBackupManager()
    case BACKUP_TYPES.WEEKLY:
      return new WeeklyBackupManager()
  }
}

/**
 * Restore commands, folders and settings from the specified backup, in the
 * same way as importing a settings file.
 * @returns true if commands were restored, false if the backup has no commands.
 */
export async function restoreFromBackup(type: BackupType): Promise<boolean> {
  const data = await createBackupManager(type).restoreFromBackup()
  if (data.commands.length === 0) return false

  const current = await enhancedSettings.get()
  const folders = data.folders ?? current.folders
  if (data.settings) {
    // Migrations mutate commands and rules. Keep the originals for fallback.
    const snapshot = structuredClone({
      ...data.settings,
      commands: data.commands,
      folders,
    })
    const migrated = await prepareImport(snapshot, current).catch((error) => {
      console.warn("Failed to migrate backup settings:", error)
      return undefined
    })
    if (migrated && backupSettingsSchema.safeParse(migrated).success) {
      await Settings.set(migrated)
      return true
    }
  }

  // Legacy or invalid settings: keep the current settings and restore commands and folders.
  await Settings.set(
    await prepareImport(
      { ...current, commands: data.commands, folders },
      current,
    ),
  )
  return true
}
