import { Command } from "@/types"
import {
  STORAGE_KEY,
  LOCAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  CMD_PREFIX,
  KEY,
} from "./storage/const"
import { BaseStorage, ChangedCallback } from "./storage/index"
import {
  CommandStorage,
  commandChangedCallback,
} from "./storage/commandStorage"
import {
  DailyBackupManager,
  WeeklyBackupManager,
  LegacyBackupManager,
} from "./storage/backupManager"

// Re-export everything from sub-modules
export {
  STORAGE_KEY,
  LOCAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  CMD_PREFIX,
  DailyBackupManager,
  WeeklyBackupManager,
}

export type { ChangedCallback, KEY }

export const Storage = {
  // Base storage methods
  ...BaseStorage,

  // New methods for command storage (will be initialized after Storage is defined)
  commandStorage: null as unknown as CommandStorage,

  // Daily backup manager
  dailyBackupManager: new DailyBackupManager(),

  // Weekly backup manager
  weeklyBackupManager: new WeeklyBackupManager(),

  // Legacy backup manager (for migration purposes)
  legacyBackupManager: new LegacyBackupManager(),

  /**
   * New command getter method (command storage compatible)
   */
  getCommands: async (): Promise<Command[]> => {
    return await Storage.commandStorage.loadCommands()
  },

  /**
   * New command setter method (command storage compatible)
   */
  setCommands: async (commands: Command[]): Promise<boolean> => {
    return await Storage.commandStorage.saveCommands(commands)
  },

  /**
   * Whether commands are saved in chrome.storage.sync. Unlike getCommands,
   * it does not fall back to the default commands.
   * Commands in the legacy format (COMMAND_COUNT) are not counted, as
   * loadCommands no longer reads them.
   */
  hasSyncCommands: async (): Promise<boolean> => {
    return await BaseStorage.has(STORAGE_KEY.SYNC_COMMAND_METADATA)
  },

  /**
   * Update commands to chrome sync storage.
   *
   * @returns {Promise<boolean>} true if success's
   * @throws {chrome.runtime.LastError} if error occurred
   */
  updateCommands: async (
    commands: Command[],
  ): Promise<boolean | chrome.runtime.LastError> => {
    return await Storage.commandStorage.updateCommands(commands)
  },

  /**
   * Add a command changed listener.
   * @param {commandChangedCallback} cb - The callback to be called when commands change.
   */
  addCommandListener: (cb: commandChangedCallback) => {
    return Storage.commandStorage.addCommandListener(cb)
  },

  /**
   * Remove a command changed listener.
   * @param {commandChangedCallback} cb - The callback to be removed.
   */
  removeCommandListener: (cb: commandChangedCallback) => {
    return Storage.commandStorage.removeCommandListener(cb)
  },
}

// Initialize command storage after Storage object is defined
Storage.commandStorage = new CommandStorage(Storage)
