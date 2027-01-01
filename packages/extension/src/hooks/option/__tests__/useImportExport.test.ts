import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { useImportExport } from "../useImportExport"
import {
  checkBackupStatus,
  readSettingsFile,
  previewMergeImport,
  importSettings,
  INITIAL_BACKUP_STATUS,
} from "@/services/settings/importExport"

vi.mock("@/services/i18n", () => ({
  t: (key: string, params?: string[]) =>
    params ? `${key}:${params.join(",")}` : key,
}))

vi.mock("@/services/settings/importExport", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/services/settings/importExport")>()
  return {
    ...actual,
    checkBackupStatus: vi.fn(),
    readSettingsFile: vi.fn(),
    previewMergeImport: vi.fn(),
    importSettings: vi.fn(),
  }
})

const mockCheckBackupStatus = vi.mocked(checkBackupStatus)
const mockReadSettingsFile = vi.mocked(readSettingsFile)
const mockPreviewMergeImport = vi.mocked(previewMergeImport)
const mockImportSettings = vi.mocked(importSettings)

describe("useImportExport", () => {
  let alertSpy: ReturnType<typeof vi.spyOn>
  let consoleSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    mockCheckBackupStatus.mockResolvedValue(INITIAL_BACKUP_STATUS)
    mockPreviewMergeImport.mockResolvedValue({
      addedCommands: 0,
      identicalDuplicates: 0,
      conflictingIds: [],
      addedFolders: 0,
      skippedFolders: 0,
      remappedFolderRefs: 0,
    })
    alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {})
    consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    alertSpy.mockRestore()
    consoleSpy.mockRestore()
  })

  const renderImportExport = async () => {
    const hook = renderHook(() => useImportExport())
    await waitFor(() => expect(mockCheckBackupStatus).toHaveBeenCalled())
    return hook
  }

  describe("selectImportFile", () => {
    it("UIE-01: should set importJson when the file is valid", async () => {
      const json = { folders: [] } as any
      mockReadSettingsFile.mockResolvedValue(json)
      const { result } = await renderImportExport()

      await act(() => result.current.selectImportFile(new File([""], "a.json")))

      expect(result.current.importJson).toBe(json)
      expect(alertSpy).not.toHaveBeenCalled()
    })

    it("UIE-02: should alert and not throw when the file is invalid", async () => {
      mockReadSettingsFile.mockRejectedValue(new SyntaxError("invalid json"))
      const { result } = await renderImportExport()

      await expect(
        act(() => result.current.selectImportFile(new File([""], "a.json"))),
      ).resolves.not.toThrow()

      expect(result.current.importJson).toBeUndefined()
      expect(alertSpy).toHaveBeenCalledWith("Option_Import_readError")
    })

    it("UIE-03: should clear the previous file when an invalid file is selected", async () => {
      mockReadSettingsFile
        .mockResolvedValueOnce({ folders: [] } as any)
        .mockRejectedValueOnce(new SyntaxError("invalid json"))
      const { result } = await renderImportExport()

      await act(() => result.current.selectImportFile(new File([""], "a.json")))
      expect(result.current.importJson).toBeDefined()

      await act(() => result.current.selectImportFile(new File([""], "b.json")))
      expect(result.current.importJson).toBeUndefined()
    })
  })

  describe("runImport", () => {
    it("UIE-04: alerts localized merge summary including folders and remapped refs", async () => {
      const json = { folders: [], commands: [] } as any
      mockReadSettingsFile.mockResolvedValue(json)
      mockImportSettings.mockResolvedValue({
        addedCommands: 2,
        identicalDuplicates: 1,
        conflictingIds: ["c1"],
        addedFolders: 1,
        skippedFolders: 0,
        remappedFolderRefs: 1,
      })
      const reloadSpy = vi.fn()
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...window.location, reload: reloadSpy },
      })

      const { result } = await renderImportExport()
      await act(() => result.current.selectImportFile(new File([""], "a.json")))
      await act(() => result.current.runImport())

      expect(mockImportSettings).toHaveBeenCalledWith(json, "merge")
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringContaining("Option_Import_complete_merge"),
      )
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringContaining("Option_Import_preview_addedFolders:1"),
      )
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringContaining("Option_Import_preview_remappedFolders:1"),
      )
      expect(reloadSpy).toHaveBeenCalledTimes(1)
    })
  })
})
