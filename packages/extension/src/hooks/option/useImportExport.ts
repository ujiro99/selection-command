import { useState, useEffect } from "react"
import type { UserSettings } from "@/types"
import { t } from "@/services/i18n"
import {
  BACKUP_TYPES,
  INITIAL_BACKUP_STATUS,
  checkBackupStatus,
  getDefaultBackupType,
  resetSettings,
  exportSettings,
  readSettingsFile,
  importSettings,
  planMergeImport,
  restoreFromBackup,
} from "@/services/settings/importExport"
import type {
  BackupType,
  BackupStatusMap,
  ImportMode,
  ImportMergeSummary,
} from "@/services/settings/importExport"
import { enhancedSettings } from "@/services/settings/enhancedSettings"

export function useImportExport() {
  const [importJson, setImportJson] = useState<UserSettings>()
  const [importMode, setImportMode] = useState<ImportMode>("merge")
  const [mergePreview, setMergePreview] = useState<ImportMergeSummary | null>(
    null,
  )
  const [backupStatus, setBackupStatus] = useState<BackupStatusMap>(
    INITIAL_BACKUP_STATUS,
  )
  const [selectedBackupType, setSelectedBackupType] = useState<BackupType>(
    BACKUP_TYPES.LEGACY,
  )

  // Check backup status on initialization
  useEffect(() => {
    checkBackupStatus().then((statusMap) => {
      setBackupStatus(statusMap)
      const defaultType = getDefaultBackupType(statusMap)
      if (defaultType) setSelectedBackupType(defaultType)
    })
  }, [])

  const reset = async () => {
    await resetSettings()
    location.reload()
  }

  const selectImportFile = async (file: File) => {
    try {
      const parsed = await readSettingsFile(file)
      setImportJson(parsed)
      const current = await enhancedSettings.get()
      setMergePreview(planMergeImport(current, parsed).summary)
    } catch (error) {
      // Clear the previously selected file so that it is not imported by mistake.
      setImportJson(undefined)
      setMergePreview(null)
      console.error("Failed to read settings file:", error)
      alert("Failed to read settings file.")
    }
  }

  const runImport = async () => {
    if (importJson == null) return
    const summary = await importSettings(importJson, importMode)
    if (summary) {
      alert(
        `Import complete (Merge):\n` +
          `• Commands added: ${summary.addedCommands}\n` +
          `• Identical duplicates skipped: ${summary.identicalDuplicates}\n` +
          `• Conflicting IDs kept existing: ${summary.conflictingIds.length}` +
          (summary.addedFolders > 0
            ? `\n• Folders added: ${summary.addedFolders}`
            : "") +
          (summary.remappedFolderRefs > 0
            ? `\n• Missing folder refs remapped to root: ${summary.remappedFolderRefs}`
            : ""),
      )
    }
    location.reload()
  }

  const restore = async () => {
    try {
      if (await restoreFromBackup(selectedBackupType)) {
        location.reload()
      } else {
        alert(t("Option_RestoreFromBackup_failed"))
      }
    } catch (error) {
      console.error("Failed to restore from backup:", error)
      alert("Failed to restore from backup.")
    }
  }

  return {
    importJson,
    importMode,
    setImportMode,
    mergePreview,
    backupStatus,
    selectedBackupType,
    setSelectedBackupType,
    reset,
    exportSettings,
    selectImportFile,
    runImport,
    restore,
  }
}
