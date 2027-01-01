import { enhancedSettings } from "@/services/settings/enhancedSettings"
import type { SettingsType, Command, CommandTrigger } from "@/types"
import { OPTION_FOLDER, STARTUP_METHOD } from "@/const"
import { Ipc, TabCommand } from "@/services/ipc"
import { capitalize } from "@/lib/utils"
import {
  commandUsesRegionCapture,
  isSelectionCommand,
  isPageActionCommand,
  isAiPromptCommand,
  isVisualSearchCommand,
} from "@/lib/commandGuards"
import { INSERT, toInsertTemplate } from "@/services/pageAction"
import { paramToStr } from "@/services/pageAction/helper"
import { startVisualSearchInTab } from "@/services/visualSearch/serviceWorker"
import { APP_ID } from "@/const"
import {
  usesSidePanel,
  preOpenSidePanel,
  cancelPreOpenedSidePanel,
} from "@/services/sidePanelPreOpen"
import {
  toCommandTree,
  type CommandTreeNode,
} from "@/services/option/commandTree"

export type executeActionProps = {
  command: Command
  /**
   * The selected text decided by the sender (e.g. the shortcut handler).
   * If undefined, the current selection in the tab is used.
   */
  selectionText?: string
  /** See ExecuteCommandParams.selectionFromClipboard. */
  selectionFromClipboard?: boolean
  /** What sent this: the context menu or a shortcut. */
  trigger: CommandTrigger
}

type Callback = () => void
type Contexts = [
  `${chrome.contextMenus.ContextType}`,
  ...`${chrome.contextMenus.ContextType}`[],
]

const callbacks = new Map<number | string, Callback>()

/**
 * Prefix of the menu ID for a command that opens the side panel.
 * The menu ID tells it without commandIdObj, which is restored
 * asynchronously after the service worker wakes up by the click.
 */
const SIDE_PANEL_MENU_PREFIX = "sidePanel:"
const PINNED_MENU_PREFIX = "pinned:"

const shouldPreOpenSidePanel = (command: Command): boolean =>
  !commandUsesRegionCapture(command) && usesSidePanel(command)

const toPinnedMenuId = (command: Command): string =>
  shouldPreOpenSidePanel(command)
    ? `${SIDE_PANEL_MENU_PREFIX}${PINNED_MENU_PREFIX}${command.id}`
    : `${PINNED_MENU_PREFIX}${command.id}`

const SELECTED_TEXT_TEMPLATE = toInsertTemplate(INSERT.SELECTED_TEXT)

/**
 * Whether a command can genuinely execute from a page-level context menu
 * without selected text. Visual Search always can; AI Prompt and Page Action
 * commands that reference {{SelectedText}} are treated as selection-only.
 */
export const supportsPageContext = (command: Command): boolean => {
  if (isVisualSearchCommand(command)) {
    return true
  }
  if (isAiPromptCommand(command)) {
    return !command.aiPromptOption.prompt.includes(SELECTED_TEXT_TEMPLATE)
  }
  if (isPageActionCommand(command)) {
    return !command.pageActionOption.steps.some((step) =>
      paramToStr(step.param).includes(SELECTED_TEXT_TEMPLATE),
    )
  }
  return false
}

/**
 * Determine valid browser context-menu contexts based on a command's input
 * requirements and whether the full selection submenu is already registered.
 * Returns null when adding a pinned entry would duplicate an existing entry.
 */
export const getPinnedMenuContexts = (
  command: Command,
  hasContextMenuSubmenu: boolean = false,
): Contexts | null => {
  if (isVisualSearchCommand(command)) {
    // Visual Search commands are excluded from the text-selection submenu, so
    // all four contexts are safe without duplicating an entry.
    return ["page", "image", "video", "selection"]
  }
  const canRunOnPage = supportsPageContext(command)
  if (hasContextMenuSubmenu) {
    // Already listed inside the Selection Command submenu for "selection".
    return canRunOnPage ? ["page"] : null
  }
  return canRunOnPage ? ["page", "selection"] : ["selection"]
}

/**
 * Get the context menu ID of the command.
 * @param {Command} command - The command shown in the menu.
 * @returns {string} The menu ID.
 */
const toMenuId = (command: Command): string =>
  shouldPreOpenSidePanel(command)
    ? `${SIDE_PANEL_MENU_PREFIX}${command.id}`
    : command.id

const isSidePanelMenuId = (menuItemId: string | number): boolean =>
  String(menuItemId).startsWith(SIDE_PANEL_MENU_PREFIX)

const createMenu = (
  options: chrome.contextMenus.CreateProperties,
): string | number => {
  const cb = () => {
    if (callbacks.has(options.id as string)) {
      // Remove self
      callbacks.delete(options.id as string)
    }
    if (callbacks.size === 0) {
      // Last callback.
      console.info("Context menu initialized successfully.")
    }
    if (chrome.runtime.lastError) {
      console.error(
        `Failed to create context menu "${options.title}":`,
        chrome.runtime.lastError,
      )
    }
  }
  const id = chrome.contextMenus.create(options, cb)
  callbacks.set(id, cb)
  return id
}

let initDelayTO: NodeJS.Timeout
let initResolve: () => void

const ROOT_MENU_ID = `${APP_ID}-root`
const ROOT_MENU_TITLE = APP_ID.split("-")
  .map((n) => capitalize(n))
  .join(" ")

const collectUnionContexts = (
  groups: Contexts[],
): Contexts => {
  const seen = new Set<`${chrome.contextMenus.ContextType}`>()
  for (const group of groups) {
    for (const ctx of group) seen.add(ctx)
  }
  return Array.from(seen) as Contexts
}

export const ContextMenu = {
  init: async () => {
    if (initResolve) {
      clearTimeout(initDelayTO)
      initResolve()
    }
    return new Promise<void>((resolve) => {
      initResolve = resolve
      initDelayTO = setTimeout(async () => {
        // Cleanup previous context menus.
        await chrome.contextMenus.removeAll()

        // Reinitialize context menus based on settings.
        const settings = await enhancedSettings.get()
        const hasContextMenuSubmenu =
          settings.startupMethod.method === STARTUP_METHOD.CONTEXT_MENU
        const pinnedEntries = settings.commands
          .filter(
            (cmd) => isSelectionCommand(cmd) && cmd.showInContextMenu !== false,
          )
          .map((command) => ({
            command,
            contexts: getPinnedMenuContexts(command, hasContextMenuSubmenu),
          }))
          .filter(
            (entry): entry is { command: Command; contexts: Contexts } =>
              entry.contexts != null,
          )

        if (hasContextMenuSubmenu) {
          const rootContexts = collectUnionContexts([
            ["selection"],
            ...pinnedEntries.map((e) => e.contexts),
          ])
          const rootId = ContextMenu.addMenus(settings, rootContexts)
          ContextMenu.addPinnedMenus(settings, rootId, pinnedEntries)
        } else if (pinnedEntries.length > 1) {
          // Group multiple top-level items under an explicit "Selection Command"
          // parent so Chrome/Brave does not auto-wrap them using manifest.name's
          // full store tagline.
          const rootContexts = collectUnionContexts(
            pinnedEntries.map((e) => e.contexts),
          )
          const rootId = createMenu({
            id: ROOT_MENU_ID,
            title: ROOT_MENU_TITLE,
            contexts: rootContexts,
          })
          ContextMenu.addPinnedMenus(settings, rootId, pinnedEntries)
        } else {
          ContextMenu.addPinnedMenus(settings, undefined, pinnedEntries)
        }
        resolve()
      }, 10)
    })
  },

  commandIdObj: {} as { [key: string | number]: Command },

  addMenus: (
    settings: SettingsType,
    rootContexts: Contexts = ["selection"],
  ): string | number => {
    const contexts = ["selection"] as Contexts
    const commands = settings.commands.filter(
      (cmd) => isSelectionCommand(cmd) && !isVisualSearchCommand(cmd),
    )
    const folders = settings.folders

    // Add the root menu using app name (without store tagline).
    const rootId = createMenu({
      id: ROOT_MENU_ID,
      title: ROOT_MENU_TITLE,
      contexts: rootContexts,
    })
    // Create hierarchical tree structure
    const tree = toCommandTree(commands, folders)
    // Recursively add menus based on tree structure
    ContextMenu.addMenusRecursive(tree, rootId, contexts, callbacks)
    return rootId
  },

  addPinnedMenus: (
    settings: SettingsType,
    parentId?: string | number,
    precomputed?: Array<{ command: Command; contexts: Contexts }>,
  ) => {
    const hasContextMenuSubmenu =
      settings.startupMethod.method === STARTUP_METHOD.CONTEXT_MENU
    const entries =
      precomputed ??
      settings.commands
        .filter(
          (cmd) => isSelectionCommand(cmd) && cmd.showInContextMenu !== false,
        )
        .map((command) => ({
          command,
          contexts: getPinnedMenuContexts(command, hasContextMenuSubmenu),
        }))
        .filter(
          (entry): entry is { command: Command; contexts: Contexts } =>
            entry.contexts != null,
        )
    for (const { command, contexts } of entries) {
      const menuId = createMenu({
        id: toPinnedMenuId(command),
        title: command.title,
        contexts,
        ...(parentId != null ? { parentId } : {}),
      })
      ContextMenu.commandIdObj[menuId] = command
    }
  },

  addMenusRecursive: (
    nodes: CommandTreeNode[],
    parentId: string | number,
    contexts: Contexts,
    callbacks: Map<number | string, Callback> = new Map(),
  ) => {
    for (const node of nodes) {
      if (node.type === "folder") {
        const folder = node.content

        // Handle OPTION_FOLDER separator
        if (folder.id === OPTION_FOLDER) {
          createMenu({
            title: "Option",
            type: "separator",
            contexts,
            id: "OptionSeparator",
            parentId,
          })
        }

        // Create folder menu
        const folderId = createMenu({
          title: folder.title,
          contexts,
          id: folder.id,
          parentId,
        })

        // Recursively add child nodes
        if (node.children && node.children.length > 0) {
          ContextMenu.addMenusRecursive(
            node.children,
            folderId,
            contexts,
            callbacks,
          )
        }
      } else {
        // Handle command
        const command = node.content as Command
        const menuId = createMenu({
          title: command.title,
          parentId,
          contexts,
          id: toMenuId(command),
        })
        ContextMenu.commandIdObj[menuId] = command
      }
    }
  },

  syncCommandIdObj: async () => {
    try {
      const settings = await enhancedSettings.get()
      // Clear existing commandIdObj
      ContextMenu.commandIdObj = {}

      if (settings.startupMethod.method === STARTUP_METHOD.CONTEXT_MENU) {
        const commands = settings.commands.filter(isSelectionCommand)
        const folders = settings.folders

        // Create hierarchical tree structure
        const tree = toCommandTree(commands, folders)

        // Build commandIdObj from tree structure
        ContextMenu.buildCommandIdObj(tree)
      }

      const hasContextMenuSubmenu =
        settings.startupMethod.method === STARTUP_METHOD.CONTEXT_MENU
      const pinnedCommands = settings.commands.filter(
        (cmd) => isSelectionCommand(cmd) && cmd.showInContextMenu === true,
      )
      for (const command of pinnedCommands) {
        if (!getPinnedMenuContexts(command, hasContextMenuSubmenu)) continue
        ContextMenu.commandIdObj[toPinnedMenuId(command)] = command
      }
    } catch (error) {
      // Ignore errors during initialization (e.g., in test environment)
      console.debug("Failed to sync commandIdObj:", error)
    }
  },

  buildCommandIdObj: (nodes: CommandTreeNode[]) => {
    for (const node of nodes) {
      if (node.type === "folder") {
        // Recursively process child nodes
        if (node.children && node.children.length > 0) {
          ContextMenu.buildCommandIdObj(node.children)
        }
      } else {
        // Add command to commandIdObj
        const command = node.content as Command
        ContextMenu.commandIdObj[toMenuId(command)] = command
      }
    }
  },

  /**
   * Open the side panel ahead when the clicked command uses it.
   * Must be called synchronously in the onClicked listener, before any await,
   * to keep the user gesture. See services/sidePanelPreOpen.ts.
   * The menu ID is checked instead of commandIdObj, which may not be
   * restored yet when the click wakes up the service worker.
   */
  preOpenSidePanel: (
    info: chrome.contextMenus.OnClickData,
    tab?: chrome.tabs.Tab,
  ) => {
    if (tab?.id != null && isSidePanelMenuId(info.menuItemId)) {
      preOpenSidePanel(tab.id)
    }
  },

  onClicked: async (
    info: chrome.contextMenus.OnClickData,
    tab?: chrome.tabs.Tab,
  ) => {
    if (tab && tab.id) {
      const command = ContextMenu.commandIdObj[info.menuItemId]
      if (!command) {
        console.warn("Command not found for menu item:", info.menuItemId)
        cancelPreOpenedSidePanel(tab.id)
        return
      }
      if (commandUsesRegionCapture(command)) {
        const tabId = tab.id
        await startVisualSearchInTab(tabId, command, {
          selectionText: info.selectionText ?? "",
          pageUrl: tab.url ?? "",
        }).catch((e) => {
          cancelPreOpenedSidePanel(tabId)
          console.debug("Failed to start region selection:", e)
        })
        return
      }
      const res = await Ipc.sendTab<executeActionProps>(
        tab.id,
        TabCommand.executeAction,
        {
          command,
          trigger: "context_menu",
        },
      )
      if (res !== true) {
        // The command does not run (e.g. the tab has no content script), so
        // do not leave a blank side panel.
        cancelPreOpenedSidePanel(tab.id)
        if (res) console.debug(res)
      }
    }
  },
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  toMenuId,
  toPinnedMenuId,
}
