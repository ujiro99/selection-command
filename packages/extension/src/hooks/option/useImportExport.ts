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
  previewMergeImport,
  restoreFromBackup,
} from "@/services/settings/importExport"
import type {
  BackupType,
  BackupStatusMap,
  ImportMode,
  ImportMergeSummary,
} from "@/services/settings/importExport"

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
      setMergePreview(await previewMergeImport(parsed))
    } catch (error) {
      // Clear the previously selected file so that it is not imported by mistake.
      setImportJson(undefined)
      setMergePreview(null)
      console.error("Failed to read settings file:", error)
      alert(t("Option_Import_readError"))
    }
  }

  const runImport = async () => {
    if (importJson == null) return
    const summary = await importSettings(importJson, importMode)
    if (summary) {
      const lines = [
        t("Option_Import_complete_merge"),
        `• ${t("Option_Import_preview_addedCommands", [String(summary.addedCommands)])}`,
        `• ${t("Option_Import_preview_identicalDuplicates", [String(summary.identicalDuplicates)])}`,
        `• ${t("Option_Import_preview_conflictingIds", [String(summary.conflictingIds.length)])}`,
      ]
      if (summary.addedFolders > 0) {
        lines.push(
          `• ${t("Option_Import_preview_addedFolders", [String(summary.addedFolders)])}`,
        )
      }
      if (summary.remappedFolderRefs > 0) {
        lines.push(
          `• ${t("Option_Import_preview_remappedFolders", [String(summary.remappedFolderRefs)])}`,
        )
      }
      alert(lines.join("\n"))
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
