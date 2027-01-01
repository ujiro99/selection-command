import { SHORTCUT_NO_SELECTION_BEHAVIOR, SHORTCUT_PLACEHOLDER } from "@/const"
import type { ShortcutCommand } from "@/types"

/**
 * Shortcut slot IDs declared in manifest.json.
 * Only slot_1..slot_3 define suggested_key bindings (Chrome limits extensions
 * to at most 4 suggested_key entries); slot_4..slot_8 are unbound by default.
 */
export const SHORTCUT_SLOT_IDS = [
  "slot_1",
  "slot_2",
  "slot_3",
  "slot_4",
  "slot_5",
  "slot_6",
  "slot_7",
  "slot_8",
] as const

export const createDefaultShortcutSlot = (id: string): ShortcutCommand => ({
  id,
  commandId: SHORTCUT_PLACEHOLDER,
  noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
})

/**
 * Preserve all existing shortcut slot assignments and append default entries
 * for any missing slots in `slotIds`. Does not mutate `existing`.
 */
export const mergeShortcutSlots = (
  existing: readonly ShortcutCommand[] = [],
  slotIds: readonly string[] = SHORTCUT_SLOT_IDS,
): ShortcutCommand[] => {
  const existingById = new Map<string, ShortcutCommand>()
  for (const item of existing) {
    if (item?.id && !existingById.has(item.id)) {
      existingById.set(item.id, item)
    }
  }

  const merged: ShortcutCommand[] = []
  for (const id of slotIds) {
    merged.push(existingById.get(id) ?? createDefaultShortcutSlot(id))
    existingById.delete(id)
  }

  // Keep any unexpected/legacy entries so nothing is silently dropped.
  for (const remaining of existingById.values()) {
    merged.push(remaining)
  }

  return merged
}
