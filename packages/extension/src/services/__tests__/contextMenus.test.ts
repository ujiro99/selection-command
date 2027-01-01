import { describe, it, expect, vi, beforeEach } from "vitest"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { ContextMenu, __test } from "../contextMenus"
import { __test as sidePanelPreOpenTest } from "../sidePanelPreOpen"

const { toMenuId, toPinnedMenuId } = __test
import { OPEN_MODE, OPTION_FOLDER, PAGE_ACTION_OPEN_MODE, ROOT_FOLDER } from "@/const"
import type { Command, CommandFolder } from "@/types"

// Mock dependencies
vi.mock("@/services/settings/enhancedSettings")
vi.mock("@/services/settings/settings")

const mockEnhancedSettings = vi.mocked(enhancedSettings)

// Mock Chrome APIs
const mockContextMenusCreate = vi.fn()
global.chrome = {
  contextMenus: {
    removeAll: vi.fn(),
    create: mockContextMenusCreate,
    onClicked: {
      removeListener: vi.fn(),
      addListener: vi.fn(),
    },
  },
} as any

describe("Service Layer Migration", () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Setup default mock
    mockEnhancedSettings.get.mockResolvedValue({
      commands: [],
      folders: [],
      pageRules: [],
      shortcuts: { shortcuts: [] },
      commandExecutionCount: 0,
      hasShownReviewRequest: false,
      startupMethod: { method: "contextMenu", threshold: 1 },
    } as any)
  })

  it("MG-02-b: should use enhancedSettings.get() in contextMenus", async () => {
    // Mock chrome.contextMenus.removeAll to call the callback
    ;(chrome.contextMenus.removeAll as any).mockImplementation(async () => {
      return
    })

    // This test will fail initially because ContextMenu.init still uses Settings.get()
    await ContextMenu.init()

    expect(mockEnhancedSettings.get).toHaveBeenCalledTimes(1)
  })
})

// Test data helpers
const createCommand = (
  id: string,
  title: string,
  parentFolderId?: string,
): Command => ({
  id,
  title,
  openMode: OPEN_MODE.POPUP,
  searchUrl: "",
  iconUrl: "",
  parentFolderId: parentFolderId || ROOT_FOLDER,
})

const createFolder = (
  id: string,
  title: string,
  parentFolderId?: string,
): CommandFolder => ({
  id,
  title,
  parentFolderId: parentFolderId || ROOT_FOLDER,
})

describe("Context Menu Multi-level Hierarchy", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let mockIdCounter = 0
    mockContextMenusCreate.mockImplementation(
      (_options: any, callback?: () => void) => {
        const menuId = `mock-menu-id-${++mockIdCounter}`
        // Call callback immediately for testing
        if (callback) {
          callback()
        }
        return menuId
      },
    )

    // Clear commandIdObj between tests
    ContextMenu.commandIdObj = {}

    // Mock chrome.contextMenus.removeAll to call the callback
    ;(chrome.contextMenus.removeAll as any).mockImplementation(async () => {})

    // Mock chrome.runtime.lastError
    global.chrome.runtime = {
      lastError: null,
    } as any
  })

  describe("Basic functionality tests", () => {
    it("CM-01: should create 1-level folder structure correctly", async () => {
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create root menu + folder + command
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(3)

      // Check root menu creation
      expect(mockContextMenusCreate).toHaveBeenNthCalledWith(
        1,
        {
          id: "selection-command-root",
          title: "Selection Command",
          contexts: ["selection"],
        },
        expect.any(Function),
      )

      // Check folder creation
      expect(mockContextMenusCreate).toHaveBeenNthCalledWith(
        2,
        {
          title: "Folder 1",
          contexts: ["selection"],
          id: "folder1",
          parentId: "mock-menu-id-1",
        },
        expect.any(Function),
      )

      // Check command creation
      expect(mockContextMenusCreate).toHaveBeenNthCalledWith(
        3,
        {
          title: "Command 1",
          parentId: "mock-menu-id-2",
          contexts: ["selection"],
          id: "cmd1",
        },
        expect.any(Function),
      )
    })

    it("CM-02: should create 2-level folder structure correctly", async () => {
      const folders = [
        createFolder("folder1", "Folder 1"),
        createFolder("folder2", "Folder 2", "folder1"),
      ]
      const commands = [createCommand("cmd1", "Command 1", "folder2")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create root menu + folder1 + folder2 + command
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(4)

      // Verify the nested structure is created correctly
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          id: "folder2",
          title: "Folder 2",
          contexts: ["selection"],
          parentId: "mock-menu-id-2", // Should be parent of folder1
        },
        expect.any(Function),
      )
    })

    it("CM-03: should create 3+ level deep structure correctly", async () => {
      const folders = [
        createFolder("folder1", "Folder 1"),
        createFolder("folder2", "Folder 2", "folder1"),
        createFolder("folder3", "Folder 3", "folder2"),
      ]
      const commands = [createCommand("cmd1", "Command 1", "folder3")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create root menu + 3 folders + command
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(5)

      // Verify deep nesting
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Folder 3",
          contexts: ["selection"],
          id: "folder3",
          parentId: "mock-menu-id-3", // Should be parent of folder2
        },
        expect.any(Function),
      )
    })

    it("CM-04: should display empty folders correctly", async () => {
      const folders = [createFolder("empty-folder", "Empty Folder")]
      const commands: Command[] = []

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create root menu + empty folder
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(2)

      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Empty Folder",
          contexts: ["selection"],
          id: "empty-folder",
          parentId: "mock-menu-id-1",
        },
        expect.any(Function),
      )
    })

    it("CM-05: should update menu when settings change", async () => {
      const mockRemoveAll = chrome.contextMenus.removeAll as any

      // Initial settings
      const initialFolders = [createFolder("folder1", "Folder 1")]
      const initialCommands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValueOnce({
        commands: initialCommands,
        folders: initialFolders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create initial menus
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(3)

      // Updated settings
      const updatedFolders = [createFolder("folder2", "Folder 2")]
      const updatedCommands = [createCommand("cmd2", "Command 2", "folder2")]

      mockEnhancedSettings.get.mockResolvedValueOnce({
        commands: updatedCommands,
        folders: updatedFolders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      // Clear mock calls for second init
      vi.clearAllMocks()
      let mockIdCounter = 0
      mockContextMenusCreate.mockImplementation(
        (_options: any, callback?: () => void) => {
          const menuId = `mock-menu-id-${++mockIdCounter}`
          // Simulate async behavior with callback
          if (callback) {
            setTimeout(() => callback(), 0)
          }
          return menuId
        },
      )

      await ContextMenu.init()

      // Should remove all previous menus and create new ones
      expect(mockRemoveAll).toHaveBeenCalledTimes(1)
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(3) // root + folder2 + cmd2

      // Check that new menu structure is created
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Folder 2",
          contexts: ["selection"],
          id: "folder2",
          parentId: "mock-menu-id-1",
        },
        expect.any(Function),
      )
    })
  })

  describe("Command processing tests", () => {
    it("CM-06: should create root-level commands correctly", async () => {
      const folders: CommandFolder[] = []
      const commands = [createCommand("root-cmd", "Root Command")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Root Command",
          parentId: "mock-menu-id-1", // Root menu ID
          contexts: ["selection"],
          id: "root-cmd",
        },
        expect.any(Function),
      )
    })

    it("CM-07: should create commands in 1-level folders correctly", async () => {
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Command should be placed in the folder, not root
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Command 1",
          parentId: "mock-menu-id-2", // Folder's menu ID
          contexts: ["selection"],
          id: "cmd1",
        },
        expect.any(Function),
      )
    })

    it("CM-08: should create commands in deep hierarchy correctly", async () => {
      const folders = [
        createFolder("folder1", "Folder 1"),
        createFolder("folder2", "Folder 2", "folder1"),
        createFolder("folder3", "Folder 3", "folder2"),
      ]
      const commands = [createCommand("deep-cmd", "Deep Command", "folder3")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Command should be in the deepest folder
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Deep Command",
          parentId: "mock-menu-id-4", // folder3's menu ID
          contexts: ["selection"],
          id: "deep-cmd",
        },
        expect.any(Function),
      )
    })

    it("CM-09: should create mixed structure (folders + commands) correctly", async () => {
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [
        createCommand("root-cmd", "Root Command"),
        createCommand("folder-cmd", "Folder Command", "folder1"),
      ]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create root + folder + 2 commands
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(4)
    })
  })

  describe("Special case tests", () => {
    it("CM-10: should display OPTION_FOLDER separator correctly", async () => {
      const folders = [createFolder(OPTION_FOLDER, "Option")]
      const commands = [
        createCommand("opt-cmd", "Option Command", OPTION_FOLDER),
      ]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should create separator before option folder
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Option",
          type: "separator",
          contexts: ["selection"],
          id: "OptionSeparator",
          parentId: "mock-menu-id-1",
        },
        expect.any(Function),
      )
    })

    it("CM-11: should handle circular reference folder structure", async () => {
      // Create circular reference: folder1 -> folder2 -> folder1
      const folders = [
        createFolder("folder1", "Folder 1", "folder2"),
        createFolder("folder2", "Folder 2", "folder1"),
      ]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should handle circular reference gracefully
      // Both folders should be created, but circular dependency should be resolved
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(5) // root + 2 folders (one duplicated due to circular ref) + 1 command

      // Verify that folders are created (exact parent structure may vary due to circular resolution)
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Folder 1",
          contexts: ["selection"],
          id: "folder1",
        }),
        expect.any(Function),
      )

      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Folder 2",
          contexts: ["selection"],
          id: "folder2",
        }),
        expect.any(Function),
      )

      // Command should be placed somewhere in the hierarchy
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Command 1",
          contexts: ["selection"],
          id: "cmd1",
        }),
        expect.any(Function),
      )
    })

    it("CM-12: should handle non-existent parent folder references", async () => {
      const folders: CommandFolder[] = []
      const commands = [
        createCommand("orphan-cmd", "Orphan Command", "non-existent"),
      ]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Orphan command should be placed under root
      expect(mockContextMenusCreate).toHaveBeenCalledWith(
        {
          title: "Orphan Command",
          parentId: "mock-menu-id-1", // Root menu ID
          contexts: ["selection"],
          id: "orphan-cmd",
        },
        expect.any(Function),
      )
    })

    it("CM-16: should be executed only the last call, if called multiple times", async () => {
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      ContextMenu.init()
      await new Promise((resolve) => setTimeout(resolve, 1))
      ContextMenu.init()
      await new Promise((resolve) => setTimeout(resolve, 1))
      ContextMenu.init()
      await new Promise((resolve) => setTimeout(resolve, 1))
      await ContextMenu.init()

      expect(mockContextMenusCreate).toHaveBeenCalledTimes(3)
    })

    it("CM-17: should be resolved, if called multiple times", async () => {
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await Promise.all([
        ContextMenu.init(),
        ContextMenu.init(),
        ContextMenu.init(),
        ContextMenu.init(),
      ])

      expect(mockContextMenusCreate).toHaveBeenCalledTimes(3)
    })
  })

  describe("Compatibility tests", () => {
    it("CM-13: should work with existing 1-level settings data", async () => {
      // This simulates the current implementation's data structure
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Should work exactly like before
      expect(mockContextMenusCreate).toHaveBeenCalledTimes(3)
      expect(ContextMenu.commandIdObj["mock-menu-id-3"]).toEqual(commands[0])
    })

    it("CM-14: should maintain commandIdObj mapping correctly", async () => {
      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [
        createCommand("cmd1", "Command 1", "folder1"),
        createCommand("cmd2", "Command 2"),
      ]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // All commands should be mapped correctly
      expect(Object.keys(ContextMenu.commandIdObj)).toHaveLength(2)
    })

    it("CM-15: should execute command when menu is clicked", async () => {
      // Mock chrome.tabs and chrome.runtime APIs
      const mockSendMessage = vi.fn().mockResolvedValue("success")
      global.chrome.tabs = {
        sendMessage: mockSendMessage,
      } as any
      global.chrome.runtime = {
        lastError: null,
      } as any

      const folders = [createFolder("folder1", "Folder 1")]
      const commands = [createCommand("cmd1", "Command 1", "folder1")]

      mockEnhancedSettings.get.mockResolvedValue({
        commands,
        folders,
        startupMethod: { method: "contextMenu", threshold: 1 },
      } as any)

      await ContextMenu.init()

      // Simulate menu click
      const mockInfo: chrome.contextMenus.OnClickData = {
        menuItemId: "mock-menu-id-3", // Command menu ID
        selectionText: "selected text",
      } as any

      const mockTab: chrome.tabs.Tab = {
        id: 123,
        url: "https://example.com",
      } as any

      await ContextMenu.onClicked(mockInfo, mockTab)

      // Should call chrome.tabs.sendMessage with correct parameters
      expect(mockSendMessage).toHaveBeenCalledWith(
        123,
        expect.objectContaining({
          command: "executeAction",
          param: {
            command: commands[0],
            trigger: "context_menu",
          },
        }),
      )
    })

    it("CM-17: should prefix the menu ID of a side panel command", () => {
      const sidePanelCommand = {
        ...createCommand("cmd-sp", "Side panel", "folder1"),
        openMode: OPEN_MODE.SIDE_PANEL,
      }
      const popupCommand = createCommand("cmd-popup", "Popup", "folder1")

      expect(toMenuId(sidePanelCommand)).toBe("sidePanel:cmd-sp")
      expect(toMenuId(popupCommand)).toBe("cmd-popup")
    })

    it("CM-17b: should never prefix pinned region-capture commands with sidePanel:", () => {
      const regularSidePanel = {
        ...createCommand("cmd-sp", "Side panel", "folder1"),
        openMode: OPEN_MODE.SIDE_PANEL,
      }
      const visualSearchSidePanel = {
        id: "cmd-vs",
        title: "Google Lens",
        iconUrl: "https://example.com/lens.png",
        openMode: OPEN_MODE.VISUAL_SEARCH,
        visualSearchOption: {
          provider: "googleLens",
          openMode: OPEN_MODE.SIDE_PANEL,
        },
      } as unknown as Command
      const capturedImagePageAction = {
        id: "cmd-pa-img",
        title: "Image PA",
        iconUrl: "https://example.com/pa.png",
        openMode: OPEN_MODE.PAGE_ACTION,
        pageActionOption: {
          startUrl: "https://example.com/upload",
          openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
          steps: [
            {
              id: "fp-1",
              param: {
                type: "filePaste",
                selector: "input[type=file]",
                value: "{{CapturedImage}}",
              },
            },
          ],
        },
      } as unknown as Command

      expect(toPinnedMenuId(regularSidePanel)).toBe("sidePanel:pinned:cmd-sp")
      expect(toPinnedMenuId(visualSearchSidePanel)).toBe("pinned:cmd-vs")
      expect(toPinnedMenuId(capturedImagePageAction)).toBe("pinned:cmd-pa-img")
      expect(toMenuId(visualSearchSidePanel)).toBe("cmd-vs")
      expect(toMenuId(capturedImagePageAction)).toBe("cmd-pa-img")
    })

    it("CM-18: should pre-open the side panel only for a side panel menu ID", () => {
      const original = global.chrome.sidePanel
      const open = vi.fn().mockResolvedValue(undefined)
      global.chrome.sidePanel = {
        open,
        setOptions: vi.fn().mockResolvedValue(undefined),
      } as any

      try {
        // Works without commandIdObj, which may not be restored yet.
        ContextMenu.commandIdObj = {}
        ContextMenu.preOpenSidePanel(
          { menuItemId: "cmd-popup" } as any,
          { id: 123 } as any,
        )
        expect(open).not.toHaveBeenCalled()

        ContextMenu.preOpenSidePanel(
          { menuItemId: "sidePanel:cmd-sp" } as any,
          { id: 123 } as any,
        )
        expect(open).toHaveBeenCalledWith({ tabId: 123 })
      } finally {
        global.chrome.sidePanel = original
        sidePanelPreOpenTest.resetPreOpenedSidePanels()
      }
    })

    it("CM-19: should close the pre-opened side panel when the tab does not accept the command", async () => {
      const original = global.chrome.sidePanel
      const close = vi.fn().mockResolvedValue(undefined)
      const setOptions = vi.fn().mockResolvedValue(undefined)
      global.chrome.sidePanel = {
        open: vi.fn().mockResolvedValue(undefined),
        close,
        setOptions,
      } as any
      // The tab without the content script resolves to undefined.
      global.chrome.tabs = {
        sendMessage: vi.fn().mockResolvedValue(undefined),
      } as any
      const command = {
        ...createCommand("cmd-sp", "Side panel", "folder1"),
        openMode: OPEN_MODE.SIDE_PANEL,
      }
      ContextMenu.commandIdObj = { "sidePanel:cmd-sp": command }
      const info = { menuItemId: "sidePanel:cmd-sp" } as any
      const tab = { id: 123 } as any

      try {
        ContextMenu.preOpenSidePanel(info, tab)
        await ContextMenu.onClicked(info, tab)

        await vi.waitFor(() => {
          expect(close).toHaveBeenCalledWith({ tabId: 123 })
        })
      } finally {
        global.chrome.sidePanel = original
        sidePanelPreOpenTest.resetPreOpenedSidePanels()
      }
    })

    it("CM-16: should not send executeAction when command is not found", async () => {
      const mockSendMessage = vi.fn().mockResolvedValue("success")
      global.chrome.tabs = {
        sendMessage: mockSendMessage,
      } as any
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})

      ContextMenu.commandIdObj = {}

      await ContextMenu.onClicked(
        { menuItemId: "unknown-menu-id" } as any,
        { id: 123 } as any,
      )

      expect(mockSendMessage).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalled()
      warnSpy.mockRestore()
    })
  })

  describe("Pinned per-command context menus (showInContextMenu)", () => {
    it("CM-20: shows true and undefined commands by default and hides explicit false", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "textSelection" },
        commands: [
          {
            ...createCommand("cmd-pinned", "Pinned Search"),
            showInContextMenu: true,
          },
          createCommand("cmd-default", "Default Search"),
          {
            ...createCommand("cmd-hidden", "Hidden Search"),
            showInContextMenu: false,
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.init()

      const created = (chrome.contextMenus.create as any).mock.calls.map(
        (call: any[]) => call[0],
      )
      const rootId = (chrome.contextMenus.create as any).mock.results[0].value
      expect(created).toHaveLength(3)
      expect(created[0]).toMatchObject({
        id: "selection-command-root",
        title: "Selection Command",
        contexts: ["selection"],
      })
      expect(created[1]).toMatchObject({
        id: "pinned:cmd-pinned",
        title: "Pinned Search",
        contexts: ["selection"],
        parentId: rootId,
      })
      expect(created[2]).toMatchObject({
        id: "pinned:cmd-default",
        title: "Default Search",
        contexts: ["selection"],
        parentId: rootId,
      })
      expect(created.some((c: any) => c.id === "pinned:cmd-hidden")).toBe(false)
    })

    it("CM-21: uses sidePanel prefix for pinned SIDE_PANEL commands so preOpenSidePanel works", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "textSelection" },
        commands: [
          {
            ...createCommand("cmd-sp", "Pinned Panel"),
            openMode: OPEN_MODE.SIDE_PANEL,
            showInContextMenu: true,
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.init()

      const created = (chrome.contextMenus.create as any).mock.calls.map(
        (call: any[]) => call[0],
      )
      expect(created[0]).toMatchObject({
        id: "sidePanel:pinned:cmd-sp",
        title: "Pinned Panel",
        contexts: ["selection"],
      })
    })

    it("CM-22: offers page and selection contexts for pinned PAGE_ACTION and AI_PROMPT commands", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "textSelection" },
        commands: [
          {
            ...createCommand("cmd-pa", "My Action"),
            openMode: OPEN_MODE.PAGE_ACTION,
            pageActionOption: { startUrl: "https://example.com", steps: [] },
            showInContextMenu: true,
          },
          {
            ...createCommand("cmd-ai", "My Prompt"),
            openMode: OPEN_MODE.AI_PROMPT,
            aiPromptOption: {
              serviceId: "chatgpt",
              prompt: "hi",
              openMode: OPEN_MODE.TAB,
            },
            showInContextMenu: true,
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.init()

      const created = (chrome.contextMenus.create as any).mock.calls.map(
        (call: any[]) => call[0],
      )
      expect(created.find((c: any) => c.title === "My Action")?.contexts).toEqual(
        ["page", "selection"],
      )
      expect(created.find((c: any) => c.title === "My Prompt")?.contexts).toEqual(
        ["page", "selection"],
      )
    })

    it("CM-23: syncCommandIdObj restores pinned commands when startupMethod is textSelection", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "textSelection" },
        commands: [
          {
            ...createCommand("cmd-sp", "Pinned Panel"),
            openMode: OPEN_MODE.SIDE_PANEL,
            showInContextMenu: true,
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.syncCommandIdObj()

      expect(ContextMenu.commandIdObj["sidePanel:pinned:cmd-sp"]?.id).toBe(
        "cmd-sp",
      )
    })

    it("CM-24: avoids duplicate selection entry when startupMethod is contextMenu", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "contextMenu" },
        commands: [
          {
            ...createCommand("cmd-pinned", "Pinned Search"),
            showInContextMenu: true,
          },
          {
            ...createCommand("cmd-ai-page", "Standalone AI"),
            openMode: OPEN_MODE.AI_PROMPT,
            aiPromptOption: {
              serviceId: "chatgpt",
              prompt: "Summarize page",
              openMode: OPEN_MODE.TAB,
            },
            showInContextMenu: true,
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.init()

      const created = (chrome.contextMenus.create as any).mock.calls.map(
        (call: any[]) => call[0],
      )
      // Selection-only pinned search must NOT be duplicated outside submenu.
      expect(created.some((c: any) => c.id === "pinned:cmd-pinned")).toBe(false)
      // Page-capable pinned AI prompt appears on "page" only (no selection duplicate).
      expect(
        created.find((c: any) => c.id === "pinned:cmd-ai-page")?.contexts,
      ).toEqual(["page"])
    })

    it("CM-25: restricts AI Prompt / Page Action using SelectedText to selection context only", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "textSelection" },
        commands: [
          {
            ...createCommand("cmd-ai-sel", "Translate Selection"),
            openMode: OPEN_MODE.AI_PROMPT,
            aiPromptOption: {
              serviceId: "chatgpt",
              prompt: "Translate: {{SelectedText}}",
              openMode: OPEN_MODE.TAB,
            },
            showInContextMenu: true,
          },
          {
            ...createCommand("cmd-pa-sel", "Type Selection"),
            openMode: OPEN_MODE.PAGE_ACTION,
            pageActionOption: {
              startUrl: "https://example.com",
              steps: [
                {
                  id: "s1",
                  delayMs: 0,
                  skipRenderWait: false,
                  param: { type: "input", value: "{{SelectedText}}" },
                },
              ],
            },
            showInContextMenu: true,
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.init()

      const created = (chrome.contextMenus.create as any).mock.calls.map(
        (call: any[]) => call[0],
      )
      expect(
        created.find((c: any) => c.id === "pinned:cmd-ai-sel")?.contexts,
      ).toEqual(["selection"])
      expect(
        created.find((c: any) => c.id === "pinned:cmd-pa-sel")?.contexts,
      ).toEqual(["selection"])
    })

    it("CM-26: preserves showInContextMenu through schema parsing", async () => {
      const { commandSchema } = await import("@/types/schema")
      const parsed = commandSchema.parse({
        id: "cmd-persist",
        title: "Pinned",
        iconUrl: "https://example.com/icon.png",
        openMode: OPEN_MODE.TAB,
        openModeSecondary: OPEN_MODE.TAB,
        spaceEncoding: "plus",
        searchUrl: "https://example.com/?q=%s",
        showInContextMenu: true,
      })
      expect(parsed.showInContextMenu).toBe(true)

      const roundTripped = commandSchema.parse(
        JSON.parse(JSON.stringify(parsed)),
      )
      expect(roundTripped.showInContextMenu).toBe(true)
    })

    it("CM-27: pins VISUAL_SEARCH command across all contexts and excludes it from text submenu", async () => {
      const enhancedSettingsModule = await import(
        "@/services/settings/enhancedSettings"
      )
      vi.spyOn(
        enhancedSettingsModule.enhancedSettings,
        "get",
      ).mockResolvedValue({
        startupMethod: { method: "contextMenu" },
        commands: [
          createCommand("cmd-1", "Google"),
          {
            id: "vs-1",
            title: "Google Lens",
            iconUrl: "https://example.com/lens.png",
            openMode: OPEN_MODE.VISUAL_SEARCH,
            showInContextMenu: true,
            visualSearchOption: {
              provider: "googleLens" as const,
              openMode: OPEN_MODE.SIDE_PANEL,
            },
          },
        ],
        folders: [],
      } as any)

      await ContextMenu.init()

      const created = (chrome.contextMenus.create as any).mock.calls.map(
        (call: any[]) => call[0],
      )
      // Snapshot-first Visual Search must NOT carry the sidePanel: prefix so
      // clicking it does not pre-open a blank side panel before region drag.
      expect(
        created.find((c: any) => c.id === "pinned:vs-1")?.contexts,
      ).toEqual(["page", "image", "video", "selection"])
      expect(
        created.find((c: any) => c.id === "sidePanel:pinned:vs-1"),
      ).toBeUndefined()
      // Excluded from the text-selection submenu so there is no duplicate.
      expect(
        created.filter((c: any) => c.title === "Google Lens"),
      ).toHaveLength(1)
    })
  })
})
