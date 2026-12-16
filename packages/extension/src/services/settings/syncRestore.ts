import { STORAGE_KEY } from "@/services/storage/const"

type StorageChanges = Record<string, chrome.storage.StorageChange>

/**
 * The keys of chrome.storage.sync that the extension never removes: a reset
 * or an import saves new values over them. Any of them may be missing, e.g.
 * the user settings on a device whose settings were never changed after
 * install (#619), so a removal of any of them is looked for.
 */
const NEVER_REMOVED_KEYS = [
  STORAGE_KEY.USER,
  STORAGE_KEY.USER_STATS,
  STORAGE_KEY.SHORTCUTS,
  STORAGE_KEY.SYNC_COMMAND_METADATA,
].map(String)

/**
 * Whether the changes remove the settings from chrome.storage.sync from
 * outside the extension.
 * Uninstalling the extension on one device removes its chrome.storage.sync,
 * and the removal is synced to the other devices of the same account
 * (#651). A removal of a key the extension itself never removes tells such
 * a removal apart from the extension's own changes.
 */
export const isRemovedFromOutside = (changes: StorageChanges): boolean =>
  NEVER_REMOVED_KEYS.some((key) => {
    const change = changes[key]
    return (
      change != null &&
      change.oldValue !== undefined &&
      change.newValue === undefined
    )
  })

/**
 * Save back the values removed from chrome.storage.sync from outside the
 * extension, e.g. by uninstalling it on another device (#651). The saved
 * values are synced again, so the other devices get them back too.
 * All keys removed by the same change are saved back, including the
 * commands, as the removal comes in one change.
 * @returns The number of keys saved back; 0 if nothing was removed from
 *   outside.
 */
export const restoreRemovedSyncData = async (
  changes: StorageChanges,
): Promise<number> => {
  if (!isRemovedFromOutside(changes)) return 0
  const removed = Object.fromEntries(
    Object.entries(changes)
      .filter(
        ([, { oldValue, newValue }]) =>
          oldValue !== undefined && newValue === undefined,
      )
      .map(([key, { oldValue }]) => [key, oldValue]),
  )
  await chrome.storage.sync.set(removed)
  return Object.keys(removed).length
}
