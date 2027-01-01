import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { ImportExport } from "../ImportExport"
import { TEST_IDS } from "@/testIds"
import { useImportExport } from "@/hooks/option/useImportExport"
import { INITIAL_BACKUP_STATUS } from "@/services/settings/importExport"

vi.mock("@/services/i18n", () => ({
  t: (key: string, params?: string[]) =>
    params ? `${key}:${params.join(",")}` : key,
}))

vi.mock("@/hooks/option/useImportExport", () => ({
  useImportExport: vi.fn(),
}))

const mockUseImportExport = vi.mocked(useImportExport)

const makeHookState = (
  overrides: Partial<ReturnType<typeof useImportExport>> = {},
) => ({
  importJson: undefined,
  importMode: "merge" as const,
  setImportMode: vi.fn(),
  mergePreview: null,
  backupStatus: INITIAL_BACKUP_STATUS,
  selectedBackupType: "legacy" as const,
  setSelectedBackupType: vi.fn(),
  reset: vi.fn(),
  exportSettings: vi.fn(),
  selectImportFile: vi.fn(),
  runImport: vi.fn(),
  restore: vi.fn(),
  ...overrides,
})

describe("ImportExport", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("IE-01: defaults to Merge mode, displays preview counts including remapped folders, and calls runImport on confirm", () => {
    const runImport = vi.fn()
    const selectImportFile = vi.fn()
    mockUseImportExport.mockReturnValue(
      makeHookState({
        importJson: { folders: [], commands: [] } as any,
        importMode: "merge",
        mergePreview: {
          addedCommands: 2,
          identicalDuplicates: 1,
          conflictingIds: ["c-dup"],
          addedFolders: 1,
          skippedFolders: 0,
          remappedFolderRefs: 3,
        },
        runImport,
        selectImportFile,
      }),
    )

    render(<ImportExport />)
    fireEvent.click(screen.getByTestId(TEST_IDS.importButton))

    expect(
      screen.getByText("Option_Import_mergeDescription"),
    ).toBeInTheDocument()
    const preview = screen.getByTestId("import-merge-preview")
    expect(preview).toHaveTextContent("Option_Import_preview_addedCommands:2")
    expect(preview).toHaveTextContent(
      "Option_Import_preview_identicalDuplicates:1",
    )
    expect(preview).toHaveTextContent("Option_Import_preview_conflictingIds:1")
    expect(preview).toHaveTextContent("Option_Import_preview_addedFolders:1")
    expect(preview).toHaveTextContent(
      "Option_Import_preview_remappedFolders:3",
    )

    const file = new File(["{}"], "settings.json", { type: "application/json" })
    fireEvent.change(screen.getByTestId(TEST_IDS.importFileInput), {
      target: { files: [file] },
    })
    expect(selectImportFile).toHaveBeenCalledWith(file)

    fireEvent.click(
      screen.getByRole("button", { name: "Option_Import" }),
    )
    expect(runImport).toHaveBeenCalledTimes(1)
  })

  it("IE-02: switches to Replace mode and hides the merge preview", () => {
    const setImportMode = vi.fn()
    mockUseImportExport.mockReturnValue(
      makeHookState({
        importMode: "merge",
        setImportMode,
        mergePreview: {
          addedCommands: 1,
          identicalDuplicates: 0,
          conflictingIds: [],
          addedFolders: 0,
          skippedFolders: 0,
          remappedFolderRefs: 0,
        },
      }),
    )

    const { rerender } = render(<ImportExport />)
    fireEvent.click(screen.getByTestId(TEST_IDS.importButton))
    expect(screen.getByTestId("import-merge-preview")).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText(/Option_Import_mode_replace/))
    expect(setImportMode).toHaveBeenCalledWith("replace")

    mockUseImportExport.mockReturnValue(
      makeHookState({
        importMode: "replace",
        setImportMode,
        mergePreview: {
          addedCommands: 1,
          identicalDuplicates: 0,
          conflictingIds: [],
          addedFolders: 0,
          skippedFolders: 0,
          remappedFolderRefs: 0,
        },
      }),
    )
    rerender(<ImportExport />)
    expect(
      screen.queryByTestId("import-merge-preview"),
    ).not.toBeInTheDocument()
    expect(screen.getByText("Option_Import_Description")).toBeInTheDocument()
  })
})
