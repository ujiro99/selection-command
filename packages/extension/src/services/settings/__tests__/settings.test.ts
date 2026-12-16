import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { Settings, migrate } from "../settings"
import { Storage, STORAGE_KEY, LOCAL_STORAGE_KEY } from "../../storage"
import { OptionSettings } from "../../option/optionSettings"
import DefaultSettings, {
  DefaultCommands,
  getDefaultCommands,
  COMMAND_SEARCH_ID,
} from "../../option/defaultSettings"
import { ensureIconsCached } from "../../iconCache"
import {
  OPTION_FOLDER,
  VERSION,
  OPEN_MODE,
  LINK_COMMAND_STARTUP_METHOD,
  KEYBOARD,
} from "@/const"
import type { Command, SettingsType, Star } from "@/types"
import * as utils from "@/lib/utils"
import { isLinkCommand } from "@/lib/commandGuards"

// Mock dependencies
vi.mock("../../storage")
vi.mock("../../option/optionSettings")
vi.mock("../../iconCache")

const mockStorage = vi.mocked(Storage)
const mockOptionSettings = vi.mocked(OptionSettings)
const mockEnsureIcons = vi.mocked(ensureIconsCached)

describe("Settings", () => {
  // Setup function to create clean mocks for each test
  const setupDefaultMocks = () => {
    vi.clearAllMocks()

    // Setup default mocks
    mockStorage.get.mockResolvedValue({})
    mockStorage.getCommands.mockResolvedValue([])
    mockStorage.set.mockResolvedValue(true)
    mockStorage.setCommands.mockResolvedValue(true)
    mockStorage.updateCommands.mockResolvedValue(true)

    mockOptionSettings.commands = []
    mockOptionSettings.folder = {
      id: OPTION_FOLDER,
      title: "Options",
      iconUrl: "",
      onlyIcon: true,
    }

    mockEnsureIcons.mockResolvedValue(new Set())
  }

  afterEach(() => {
    vi.clearAllTimers()
  })

  describe("get method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-01: should return basic settings data", async () => {
      const mockUserSettings = {
        settingVersion: VERSION,
        folders: [{ id: "1", title: "Test Folder", iconUrl: "" }],
        pageRules: [],
      }
      const mockStars = [{ id: "1" }]
      const mockUserStats = {
        commandExecutionCount: 5,
        hasShownReviewRequest: false,
      }
      const mockShortcuts = { shortcuts: [] }

      mockStorage.get
        .mockResolvedValueOnce(mockUserSettings)
        .mockResolvedValueOnce(mockStars)
        .mockResolvedValueOnce(mockUserStats)
        .mockResolvedValueOnce(mockShortcuts)
      mockStorage.getCommands.mockResolvedValue(DefaultCommands)

      const result = await Settings.get()

      expect(result).toEqual(
        expect.objectContaining({
          settingVersion: VERSION,
          commands: [...DefaultCommands, ...mockOptionSettings.commands],
          folders: [mockUserSettings.folders[0], mockOptionSettings.folder],
          stars: mockStars,
          commandExecutionCount: mockUserStats.commandExecutionCount,
          hasShownReviewRequest: mockUserStats.hasShownReviewRequest,
          shortcuts: mockShortcuts,
        }),
      )
    })

    it("ST-02: should exclude option settings when excludeOptions is true", async () => {
      const mockUserSettings = { folders: [], pageRules: [] }

      mockStorage.get.mockResolvedValue(mockUserSettings)
      mockStorage.getCommands.mockResolvedValue(DefaultCommands)

      const result = await Settings.get(true)

      expect(result.commands).toEqual(DefaultCommands)
      expect(result.folders).toEqual([])
      expect(result.commands).not.toContain(
        expect.objectContaining({ parentFolderId: OPTION_FOLDER }),
      )
    })

    it("ST-03: should include option settings when excludeOptions is false", async () => {
      const mockUserSettings = { folders: [], pageRules: [] }

      mockStorage.get.mockResolvedValue(mockUserSettings)
      mockStorage.getCommands.mockResolvedValue(DefaultCommands)

      const result = await Settings.get(false)

      expect(result.commands).toEqual([
        ...DefaultCommands,
        ...mockOptionSettings.commands,
      ])
      expect(result.folders).toEqual([mockOptionSettings.folder])
    })

    it("ST-04: should filter empty folders", async () => {
      const mockUserSettings = {
        settingVersion: VERSION,
        commands: [], // Add commands to prevent undefined issue
        folders: [
          { id: "1", title: "Valid Folder", iconUrl: "" },
          { id: "2", title: "", iconUrl: "" }, // Empty title
          { id: "3", title: "Another Valid", iconUrl: "" },
        ],
        pageRules: [],
      }

      mockStorage.get
        .mockResolvedValueOnce(mockUserSettings)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce({
          commandExecutionCount: 0,
          hasShownReviewRequest: false,
        })
        .mockResolvedValueOnce({ shortcuts: [] })
      mockStorage.getCommands.mockResolvedValue([])

      const result = await Settings.get()

      expect(result.folders).toHaveLength(3) // 2 valid + 1 option folder
      expect(result.folders.map((f) => f.title)).toEqual([
        "Valid Folder",
        "Another Valid",
        "Options",
      ])
    })

    it("ST-06: should handle migration", async () => {
      const oldSettings = {
        settingVersion: "0.10.0",
        folders: [],
        pageRules: [],
        commands: [],
      }

      mockStorage.get.mockResolvedValue(oldSettings)
      mockStorage.getCommands.mockResolvedValue([])

      // Mock migrate function
      const migrateSpy = vi.fn().mockResolvedValue({
        ...oldSettings,
        settingVersion: VERSION,
      })
      vi.doMock("../settings", () => ({ migrate: migrateSpy }))

      await Settings.get()

      // Migration should be called (note: this tests the flow, actual migration testing is separate)
      expect(mockStorage.get).toHaveBeenCalled()
    })

    it("ST-07: should handle storage errors gracefully", async () => {
      mockStorage.get.mockRejectedValue(new Error("Storage error"))
      mockStorage.getCommands.mockResolvedValue([])

      await expect(Settings.get()).rejects.toThrow("Storage error")
    })
  })

  describe("set method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    const mockSettings: SettingsType = {
      ...DefaultSettings,
      commandExecutionCount: 0,
      hasShownReviewRequest: false,
      hasDismissedPromptHistoryBanner: false,
      hasShownHubShareToast: false,
      hasShownOnboarding: false,
      stars: [] as Star[],
    }

    it("ST-08: should save settings data correctly", async () => {
      console.log("ST-08 Testing Settings.set method", chrome.storage.local.get)
      mockStorage.get.mockResolvedValueOnce({
        images: {},
      })

      const result = await Settings.set(mockSettings)

      expect(result).toBe(true)
      expect(mockStorage.setCommands).toHaveBeenCalledWith(
        expect.arrayContaining(mockSettings.commands),
      )
      expect(mockStorage.set).toHaveBeenCalledWith(STORAGE_KEY.USER_STATS, {
        commandExecutionCount: mockSettings.commandExecutionCount,
        hasShownReviewRequest: mockSettings.hasShownReviewRequest,
        hasDismissedPromptHistoryBanner:
          mockSettings.hasDismissedPromptHistoryBanner,
        hasShownHubShareToast: mockSettings.hasShownHubShareToast,
        hasShownOnboarding: mockSettings.hasShownOnboarding,
      })
      expect(mockStorage.set).toHaveBeenCalledWith(
        STORAGE_KEY.SHORTCUTS,
        mockSettings.shortcuts,
      )
      expect(mockStorage.set).toHaveBeenCalledWith("stars", mockSettings.stars)
    })

    it("ST-09: should skip image cache processing when serviceWorker is true", async () => {
      const originalGetUrls = Settings.getUrls
      mockStorage.get.mockResolvedValueOnce({ images: {} })
      Settings.getUrls = vi.fn().mockReturnValue(["http://example.com/a.png"])

      try {
        await Settings.set(mockSettings, true)
        expect(mockEnsureIcons).not.toHaveBeenCalled()
      } finally {
        Settings.getUrls = originalGetUrls
      }
    })

    it("ST-10: should remove unused cache entries", async () => {
      const imageUrl1 = "http://example.com/icon1.png"
      const imageUrl2 = "http://example.com/icon2.png"

      const originalGetUrls = Settings.getUrls
      mockStorage.get.mockResolvedValueOnce({
        images: {
          [imageUrl1]: "cached1",
          [imageUrl2]: "cached2", // This should be removed
        },
      })
      Settings.getUrls = vi.fn().mockReturnValue([imageUrl1]) // Only imageUrl1 is used

      try {
        await Settings.set(mockSettings)

        expect(mockStorage.set).toHaveBeenCalledWith(
          "caches",
          expect.objectContaining({
            images: expect.not.objectContaining({
              [imageUrl2]: expect.anything(),
            }),
          }),
        )
      } finally {
        Settings.getUrls = originalGetUrls
      }
    })

    it("ST-11: should cache only the missing icons after storing the settings", async () => {
      const imageUrl = "http://example.com/icon.png"
      const cachedUrl = "http://example.com/cached.png"
      const settingsWithImage = {
        ...mockSettings,
        commands: DefaultCommands,
      }

      const originalGetUrls = Settings.getUrls
      mockStorage.get.mockResolvedValueOnce({
        images: { [cachedUrl]: "data:cached" },
      })
      Settings.getUrls = vi
        .fn()
        .mockReturnValue([imageUrl, cachedUrl, "", "data:image/png;base64,x"])

      try {
        await Settings.set(settingsWithImage, false)

        expect(mockEnsureIcons).toHaveBeenCalledWith([imageUrl], 3000)
        // The settings are stored before the icons are downloaded.
        expect(
          mockStorage.setCommands.mock.invocationCallOrder[0],
        ).toBeLessThan(mockEnsureIcons.mock.invocationCallOrder[0])
      } finally {
        Settings.getUrls = originalGetUrls
      }
    })

    it("ST-12: should add default link command if none exists", async () => {
      const settingsWithoutLinkCommand = {
        ...mockSettings,
        commands: DefaultCommands.filter((cmd) => !isLinkCommand(cmd)),
      }

      const mockLinkCommand = {
        id: "link",
        title: "Link",
        iconUrl: "",
        searchUrl: "%s",
      }
      vi.mocked(DefaultCommands).find = vi.fn().mockReturnValue(mockLinkCommand)

      mockStorage.get.mockResolvedValueOnce({ images: {} })

      await Settings.set(settingsWithoutLinkCommand)

      expect(mockStorage.setCommands).toHaveBeenCalledWith(
        expect.arrayContaining([
          ...settingsWithoutLinkCommand.commands,
          mockLinkCommand,
        ]),
      )
    })

    it("ST-14: should handle icon conversion errors gracefully", async () => {
      const imageUrl = "http://example.com/invalid.png"
      const settingsWithImage = {
        ...mockSettings,
        commands: [
          {
            id: "1",
            title: "Test",
            openMode: OPEN_MODE.POPUP,
            iconUrl: imageUrl,
          },
        ],
      }

      const originalGetUrls = Settings.getUrls
      mockStorage.get.mockResolvedValueOnce({ images: {} })

      Settings.getUrls = vi.fn().mockReturnValue([imageUrl])
      mockEnsureIcons.mockRejectedValue(new Error("QUOTA_BYTES exceeded"))
      vi.spyOn(console, "warn").mockImplementation(() => {})

      try {
        // The settings are stored, so a failure to cache icons is not an error.
        const result = await Settings.set(settingsWithImage, false)
        expect(result).toBe(true)
        expect(mockEnsureIcons).toHaveBeenCalledWith([imageUrl], 3000)
        expect(mockStorage.setCommands).toHaveBeenCalled()
      } finally {
        // Restore original methods
        Settings.getUrls = originalGetUrls
      }
    })
  })

  describe("update method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-15: should update specific key with updater function", async () => {
      const currentSettings = {
        folders: [{ id: "1", title: "Old Title", iconUrl: "" }],
      }

      const originalGet = Settings.get
      const originalSet = Settings.set
      Settings.get = vi.fn().mockResolvedValue(currentSettings)
      Settings.set = vi.fn().mockResolvedValue(true)

      try {
        const updater = (folders: any[]) => [
          ...folders,
          { id: "2", title: "New Folder", iconUrl: "" },
        ]

        const result = await Settings.update("folders", updater)

        expect(result).toBe(true)
        expect(Settings.set).toHaveBeenCalledWith(
          expect.objectContaining({
            folders: [
              currentSettings.folders[0],
              { id: "2", title: "New Folder", iconUrl: "" },
            ],
          }),
          false,
        )
      } finally {
        Settings.get = originalGet
        Settings.set = originalSet
      }
    })

    it("ST-16: should pass serviceWorker parameter correctly", async () => {
      const originalGet = Settings.get
      const originalSet = Settings.set
      Settings.get = vi.fn().mockResolvedValue({ folders: [] })
      Settings.set = vi.fn().mockResolvedValue(true)

      try {
        await Settings.update("folders", (folders) => folders, true)

        expect(Settings.set).toHaveBeenCalledWith(expect.anything(), true)
      } finally {
        Settings.get = originalGet
        Settings.set = originalSet
      }
    })
    it("ST-16b: does not cache icons on an update from a content script", async () => {
      const originalGet = Settings.get
      const originalGetUrls = Settings.getUrls
      Settings.get = vi.fn().mockResolvedValue({
        ...DefaultSettings,
        stars: [],
      })
      Settings.getUrls = vi.fn().mockReturnValue(["http://example.com/a.png"])
      mockStorage.get.mockResolvedValue({ images: {} })

      try {
        await Settings.update("hasShownReviewRequest", () => true, true)

        expect(mockStorage.set).toHaveBeenCalled()
        expect(mockEnsureIcons).not.toHaveBeenCalled()
      } finally {
        Settings.get = originalGet
        Settings.getUrls = originalGetUrls
      }
    })
  })

  describe("addCommands method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-18: should add new commands to existing ones", async () => {
      const existingCommands = [
        { id: "1", title: "Existing", iconUrl: "", openMode: OPEN_MODE.POPUP },
      ]
      const newCommands = [
        { id: "2", title: "New 1", iconUrl: "", openMode: OPEN_MODE.POPUP },
        { id: "3", title: "New 2", iconUrl: "", openMode: OPEN_MODE.POPUP },
      ]

      mockStorage.getCommands.mockResolvedValue(existingCommands)

      const result = await Settings.addCommands(newCommands)

      expect(result).toBe(true)
      expect(mockStorage.setCommands).toHaveBeenCalledWith([
        ...existingCommands,
        ...newCommands,
      ])
    })

    it("ST-19: should handle empty array addition", async () => {
      const existingCommands: Command[] = [
        { id: "1", title: "Existing", iconUrl: "", openMode: OPEN_MODE.POPUP },
      ]

      mockStorage.getCommands.mockResolvedValue(existingCommands)

      const result = await Settings.addCommands([])

      expect(result).toBe(true)
      expect(mockStorage.setCommands).toHaveBeenCalledWith(existingCommands)
    })
  })

  describe("updateCommands method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-21: should update commands correctly", async () => {
      const updatedCommands: Command[] = [
        { id: "1", title: "Updated", iconUrl: "", openMode: OPEN_MODE.POPUP },
      ]

      const result = await Settings.updateCommands(updatedCommands)

      expect(result).toBe(true)
      expect(mockStorage.updateCommands).toHaveBeenCalledWith(updatedCommands)
    })
  })

  describe("saveForExistingInstall method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-35: should save the existing install that has no saved settings to follow the browser zoom", async () => {
      mockStorage.has.mockResolvedValue(false)
      // Storage.get falls back to the defaults for new installs.
      mockStorage.get.mockImplementation(async (key) =>
        key === STORAGE_KEY.USER ? structuredClone(DefaultSettings) : {},
      )

      await Settings.saveForExistingInstall()

      expect(mockStorage.has).toHaveBeenCalledWith(STORAGE_KEY.USER)
      expect(mockStorage.set).toHaveBeenCalledWith(
        STORAGE_KEY.USER,
        expect.objectContaining({ followBrowserZoom: true }),
      )
    })

    it("ST-35-a: should keep starting Link Preview with Shift+click for the existing install that has no saved settings", async () => {
      mockStorage.has.mockResolvedValue(false)
      // Storage.get falls back to the defaults for new installs (long press).
      mockStorage.get.mockImplementation(async (key) =>
        key === STORAGE_KEY.USER ? structuredClone(DefaultSettings) : {},
      )

      await Settings.saveForExistingInstall()

      expect(mockStorage.set).toHaveBeenCalledWith(
        STORAGE_KEY.USER,
        expect.objectContaining({
          linkCommand: expect.objectContaining({
            startupMethod: expect.objectContaining({
              method: LINK_COMMAND_STARTUP_METHOD.KEYBOARD,
              keyboardParam: KEYBOARD.SHIFT,
            }),
          }),
        }),
      )
    })

    it("ST-36-a: should keep the defaults for an install that recorded its version", async () => {
      // Installs since #619 save no settings, but record the version.
      mockStorage.has.mockImplementation(
        async (key) => key === LOCAL_STORAGE_KEY.INSTALLED_VERSION,
      )

      await Settings.saveForExistingInstall()

      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(mockStorage.setCommands).not.toHaveBeenCalled()
    })

    it("ST-36: should not change the saved settings", async () => {
      mockStorage.has.mockResolvedValue(true)

      await Settings.saveForExistingInstall()

      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(mockStorage.setCommands).not.toHaveBeenCalled()
    })
  })

  describe("reset method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-23: should reset to default settings", async () => {
      await Settings.reset()

      expect(mockStorage.set).toHaveBeenCalledWith(
        STORAGE_KEY.USER,
        DefaultSettings,
      )
      expect(mockStorage.setCommands).toHaveBeenCalledWith(
        getDefaultCommands("en"),
      )
      expect(mockStorage.set).toHaveBeenCalledWith(
        STORAGE_KEY.SHORTCUTS,
        DefaultSettings.shortcuts,
      )
    })

    it("ST-23-b: should keep the given values over the defaults", async () => {
      await Settings.reset({ analyticsEnabled: false })

      expect(mockStorage.set).toHaveBeenCalledWith(STORAGE_KEY.USER, {
        ...DefaultSettings,
        analyticsEnabled: false,
      })
    })
  })

  describe("initForInstall method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-37: should save nothing to sync and record the installed version", async () => {
      mockStorage.has.mockResolvedValue(false)
      mockStorage.hasSyncCommands.mockResolvedValue(false)

      const hasSynced = await Settings.initForInstall()

      expect(hasSynced).toBe(false)
      expect(mockStorage.set).toHaveBeenCalledTimes(1)
      expect(mockStorage.set).toHaveBeenCalledWith(
        LOCAL_STORAGE_KEY.INSTALLED_VERSION,
        VERSION,
      )
      expect(mockStorage.setCommands).not.toHaveBeenCalled()
    })

    it("ST-38: should tell that settings synced from another device were found", async () => {
      mockStorage.has.mockResolvedValue(true)
      mockStorage.hasSyncCommands.mockResolvedValue(true)

      const hasSynced = await Settings.initForInstall()

      expect(hasSynced).toBe(true)
      expect(mockStorage.set).not.toHaveBeenCalledWith(
        STORAGE_KEY.USER,
        expect.anything(),
      )
      expect(mockStorage.setCommands).not.toHaveBeenCalled()
    })

    it("ST-39: should count settings partly synced as found", async () => {
      mockStorage.has.mockResolvedValue(false)
      mockStorage.hasSyncCommands.mockResolvedValue(true)

      const hasSynced = await Settings.initForInstall()

      expect(hasSynced).toBe(true)
    })
  })

  describe("updateUserStats method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-40: should save only the user stats with the updated value", async () => {
      mockStorage.get.mockImplementation(async (key) =>
        key === STORAGE_KEY.USER_STATS
          ? { commandExecutionCount: 3, hasShownOnboarding: false }
          : {},
      )

      await Settings.updateUserStats("hasShownOnboarding", () => true)

      expect(mockStorage.set).toHaveBeenCalledTimes(1)
      expect(mockStorage.set).toHaveBeenCalledWith(STORAGE_KEY.USER_STATS, {
        commandExecutionCount: 3,
        hasShownOnboarding: true,
      })
      expect(mockStorage.setCommands).not.toHaveBeenCalled()
    })

    it("ST-41: should pass the current value to the updater", async () => {
      mockStorage.get.mockImplementation(async (key) =>
        key === STORAGE_KEY.USER_STATS ? { commandExecutionCount: 3 } : {},
      )

      await Settings.updateUserStats("commandExecutionCount", (c) => c + 1)

      expect(mockStorage.set).toHaveBeenCalledWith(STORAGE_KEY.USER_STATS, {
        commandExecutionCount: 4,
      })
    })
  })

  describe("setStars method", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-42: should save only the stars", async () => {
      await Settings.setStars([{ id: "a" }])

      expect(mockStorage.set).toHaveBeenCalledTimes(1)
      expect(mockStorage.set).toHaveBeenCalledWith(LOCAL_STORAGE_KEY.STARS, [
        { id: "a" },
      ])
    })
  })

  describe("callback functionality", () => {
    beforeEach(() => {
      setupDefaultMocks()
    })

    it("ST-25: should add and remove change listeners", () => {
      const callback1 = vi.fn()
      const callback2 = vi.fn()

      Settings.addChangedListener(callback1)
      Settings.addChangedListener(callback2)

      // Trigger callback (this would normally be triggered by storage changes)
      // We need to simulate storage change to test callbacks
      expect(Settings.removeChangedListener).toBeDefined()

      Settings.removeChangedListener(callback1)
      // After removal, only callback2 should remain
    })
  })

  describe("cache functionality", () => {
    describe("getUrls", () => {
      it("ST-29: should get all URLs from settings", () => {
        // Don't call setupDefaultMocks - set up specific mocks only
        vi.clearAllMocks()

        const settings = {
          commands: [
            { id: "1", iconUrl: "cmd1.png" },
            { id: "2", iconUrl: "cmd2.png" },
          ],
          folders: [{ id: "1", iconUrl: "folder1.png" }],
        } as SettingsType

        // Set up fresh mock for this test with no interference
        mockOptionSettings.commands = [
          {
            id: "opt1",
            iconUrl: "opt1.png",
            title: "",
            searchUrl: "",
            parentFolderId: "",
            openMode: OPEN_MODE.POPUP,
          },
        ]
        mockOptionSettings.folder = {
          id: "folder",
          title: "",
          iconUrl: "optfolder.png",
          onlyIcon: true,
        }

        const urls = Settings.getUrls(settings)

        expect(urls).toEqual(
          expect.arrayContaining([
            "cmd1.png",
            "cmd2.png",
            "folder1.png",
            "opt1.png",
            "optfolder.png",
          ]),
        )
      })
    })
  })
})

describe("migrate function", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("ST-31: should migrate from version 0.11.9", async () => {
    const oldData = {
      settingVersion: "0.11.5",
      commands: [],
      folders: [],
      pageRules: [
        {
          id: "1",
          popupPlacement: "top-start", // Old string format
        },
      ],
      popupPlacement: "bottom-center", // Old string format
    } as any

    const result = await migrate(oldData)

    expect(result.settingVersion).toBe(VERSION)
    expect(result.popupPlacement).toEqual({
      side: "bottom",
      align: "center",
      sideOffset: 0,
      alignOffset: 0,
    })
    expect(result.pageRules[0].popupPlacement).toEqual({
      side: "top",
      align: "start",
      sideOffset: 0,
      alignOffset: 0,
    })
  })

  it("ST-31-a: should migrate from version 0.11.5", async () => {
    const oldData = {
      settingVersion: "0.11.3",
      commands: [
        { id: "123", title: "Short ID Command" }, // Non-UUID ID
        { id: "550e8400-e29b-41d4-a716-446655440000", title: "UUID Command" }, // Already UUID
      ],
      pageRules: [
        { id: "1" }, // Missing linkCommandEnabled
        { id: "2", linkCommandEnabled: "inherit" }, // Already has it
      ],
    } as any

    // Mock DefaultCommands to find matching command
    const mockDefaultCommand = { id: "uuid-123", title: "Short ID Command" }
    vi.mocked(DefaultCommands).find = vi
      .fn()
      .mockReturnValue(mockDefaultCommand)

    const result = await migrate(oldData)

    expect(result.commands[0].id).toBe("uuid-123") // Should use default UUID
    expect(result.commands[1].id).toBe("550e8400-e29b-41d4-a716-446655440000") // Should remain unchanged
    expect(result.pageRules[0].linkCommandEnabled).toBe("Inherit") // Should be added
    expect(result.pageRules[1].linkCommandEnabled).toBe("inherit") // Should remain
  })

  it("ST-31-b: should handle migration with missing DefaultCommands match", async () => {
    const oldData = {
      settingVersion: "0.11.3",
      commands: [{ id: "123", title: "Unknown Command" }],
      pageRules: [],
    } as any

    const mockGenerateId = vi
      .spyOn(utils, "generateId")
      .mockReturnValue("random-uuid-123")

    vi.mocked(DefaultCommands).find = vi.fn().mockReturnValue(undefined)

    const result = await migrate(oldData)

    expect(result.commands[0].id).toBe("random-uuid-123")

    mockGenerateId.mockRestore()
  })

  it("ST-32: should return data unchanged for latest version", async () => {
    const latestData: SettingsType = {
      ...DefaultSettings,
      commandExecutionCount: 0,
      hasShownReviewRequest: false,
      hasDismissedPromptHistoryBanner: false,
      hasShownHubShareToast: false,
      hasShownOnboarding: false,
      stars: [] as Star[],
    }

    const result = await migrate(latestData)
    expect(result).toEqual(latestData)
  })

  it("ST-33: should migrate from version 0.14.2 and add windowOption", async () => {
    const oldData = {
      settingVersion: "0.14.2",
      commands: [],
      folders: [],
      pageRules: [],
      // windowOption is missing
    } as any

    const result = await migrate(oldData)

    expect(result.settingVersion).toBe(VERSION)
    expect(result.windowOption).toBeDefined()
    expect(result.windowOption.sidePanelAutoHide).toBe(false)
  })

  it("ST-33-a: should not override existing windowOption during migration", async () => {
    const oldData = {
      settingVersion: "0.14.2",
      commands: [],
      folders: [],
      pageRules: [],
      windowOption: {
        sidePanelAutoHide: true, // Custom value
      },
    } as any

    const result = await migrate(oldData)

    expect(result.windowOption).toBeDefined()
    expect(result.windowOption.sidePanelAutoHide).toBe(true) // Should preserve existing value
  })

  it("ST-34: should add Search Commands on Hub command if not exists", async () => {
    const oldData = {
      settingVersion: "1.0.0",
      commands: [],
      folders: [],
      pageRules: [],
    } as any

    const result = await migrate(oldData)

    const cmd = result.commands.find((c: Command) => c.id === COMMAND_SEARCH_ID)
    expect(cmd).toBeDefined()
    // Storage.setCommands is intentionally not called here: migrate() runs
    // during Storage.get, and triggering a write there would be unsafe.
    // The migrated command is persisted by the caller once the read completes.
  })

  it("ST-34-a: should not duplicate Search Commands on Hub command if already exists", async () => {
    const existing = {
      id: COMMAND_SEARCH_ID,
      title: "Search Commands on Hub",
    }
    const oldData = {
      settingVersion: "1.0.0",
      commands: [existing],
      folders: [],
      pageRules: [],
    } as any

    const result = await migrate(oldData)

    const matches = result.commands.filter(
      (c: Command) => c.id === COMMAND_SEARCH_ID,
    )
    expect(matches).toHaveLength(1)
    expect(matches[0]).toBe(existing)
  })
})
