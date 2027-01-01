import { describe, it, expect, vi, beforeEach } from "vitest"
import {
  planMergeImport,
  previewMergeImport,
  importSettings,
} from "../importExport"
import { Settings } from "@/services/settings/settings"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { migrate } from "@/services/settings/migration"
import DefaultSettings from "@/services/option/defaultSettings"
import { OPEN_MODE, ROOT_FOLDER } from "@/const"
import type { UserSettings } from "@/types"

vi.mock("@/services/settings/settings", () => ({
  Settings: { reset: vi.fn(), set: vi.fn() },
}))
vi.mock("@/services/settings/enhancedSettings", () => ({
  enhancedSettings: { get: vi.fn(), getSection: vi.fn() },
}))
vi.mock("@/services/settings/migration", () => ({
  migrate: vi.fn((s) => Promise.resolve(s)),
}))

const makeCmd = (id: string, title: string, parentFolderId = ROOT_FOLDER) =>
  ({
    id,
    title,
    iconUrl: "https://example.com/i.png",
    openMode: OPEN_MODE.TAB,
    searchUrl: `https://example.com/?q=%s&id=${id}`,
    parentFolderId,
  }) as any

describe("Track A — planMergeImport & importSettings(mode)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("merges new commands/folders, distinguishes identical vs conflicting IDs, remaps missing folders, and preserves settings/shortcuts", () => {
    const existing = {
      ...DefaultSettings,
      folders: [{ id: "f1", title: "Existing Folder" }],
      commands: [makeCmd("c1", "Same", "f1"), makeCmd("c2", "Keep Existing")],
      shortcuts: {
        shortcuts: [{ id: "slot_1", commandId: "c1" }],
      },
      linkCommand: {
        ...DefaultSettings.linkCommand,
        startupMethod: {
          ...DefaultSettings.linkCommand.startupMethod,
          leftClickHoldParam: 700,
        },
      },
    } as UserSettings

    const identicalWithDifferentKeyOrder = {
      searchUrl: "https://example.com/?q=%s&id=c1",
      parentFolderId: "f1",
      openMode: OPEN_MODE.TAB,
      iconUrl: "https://example.com/i.png",
      title: "Same",
      id: "c1",
    } as any

    const imported = {
      ...DefaultSettings,
      folders: [
        { id: "f1", title: "Renamed In File" },
        { id: "f2", title: "New Folder" },
      ],
      commands: [
        identicalWithDifferentKeyOrder,
        makeCmd("c2", "Imported Conflict"),
        makeCmd("c3", "Brand New In f2", "f2"),
        makeCmd("c4", "Orphan Folder Ref", "missing-folder"),
      ],
      shortcuts: {
        shortcuts: [{ id: "slot_1", commandId: "c3" }],
      },
      linkCommand: {
        ...DefaultSettings.linkCommand,
        startupMethod: {
          ...DefaultSettings.linkCommand.startupMethod,
          leftClickHoldParam: 100,
        },
      },
    } as UserSettings

    const { merged, summary } = planMergeImport(existing, imported)

    expect(summary).toEqual({
      addedCommands: 2,
      identicalDuplicates: 1,
      conflictingIds: ["c2"],
      addedFolders: 1,
      skippedFolders: 1,
      remappedFolderRefs: 1,
    })

    // Existing order & content preserved, new items appended.
    expect(merged.folders.map((f) => f.id)).toEqual(["f1", "f2"])
    expect(merged.folders[0].title).toBe("Existing Folder")
    expect(merged.commands.map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"])
    expect(merged.commands[1].title).toBe("Keep Existing")
    expect(merged.commands[2].parentFolderId).toBe("f2")
    expect(merged.commands[3].parentFolderId).toBe(ROOT_FOLDER)

    // Current settings & shortcut assignments preserved untouched.
    expect(merged.shortcuts).toEqual(existing.shortcuts)
    expect(merged.linkCommand.startupMethod.leftClickHoldParam).toBe(700)
  })

  it("importSettings('merge') persists merged result and returns summary", async () => {
    const current = {
      ...DefaultSettings,
      commands: [makeCmd("c1", "Existing")],
      folders: [],
    } as UserSettings
    const incoming = {
      ...DefaultSettings,
      commands: [makeCmd("c1", "Existing"), makeCmd("c2", "New")],
      folders: [],
    } as UserSettings
    vi.mocked(enhancedSettings.get).mockResolvedValue(current as any)

    const summary = await importSettings(incoming, "merge")

    expect(migrate).toHaveBeenCalledTimes(1)
    expect(summary).toMatchObject({
      addedCommands: 1,
      identicalDuplicates: 1,
      conflictingIds: [],
    })
    expect(Settings.set).toHaveBeenCalledWith(
      expect.objectContaining({
        commands: expect.arrayContaining([
          expect.objectContaining({ id: "c1" }),
          expect.objectContaining({ id: "c2" }),
        ]),
      }),
    )
  })

  it("previewMergeImport runs migrate before planning so preview matches execution", async () => {
    const current = {
      ...DefaultSettings,
      commands: [makeCmd("c1", "Normalized")],
      folders: [],
    } as UserSettings
    const rawIncoming = {
      ...DefaultSettings,
      commands: [makeCmd("c1", "Legacy Title")],
      folders: [],
    } as UserSettings
    vi.mocked(enhancedSettings.get).mockResolvedValue(current as any)
    vi.mocked(migrate).mockResolvedValueOnce({
      ...rawIncoming,
      commands: [makeCmd("c1", "Normalized")],
    } as any)

    const summary = await previewMergeImport(rawIncoming)

    expect(migrate).toHaveBeenCalledTimes(1)
    expect(summary.identicalDuplicates).toBe(1)
    expect(summary.conflictingIds).toEqual([])
    expect(Settings.set).not.toHaveBeenCalled()
  })
})
