import { describe, it, expect } from "vitest"
import { SHORTCUT_NO_SELECTION_BEHAVIOR, SHORTCUT_PLACEHOLDER } from "@/const"
import DefaultSettings from "@/services/option/defaultSettings"
import { SHORTCUT_SLOT_IDS, mergeShortcutSlots } from "../slots"
import manifest from "../../../../manifest.json"

describe("shortcut slots", () => {
  it("declares slot_1 through slot_8 in manifest.json with at most 4 suggested_key bindings", () => {
    const cmds = manifest.commands as Record<
      string,
      { description?: string; suggested_key?: Record<string, string> }
    >
    expect(Object.keys(cmds)).toEqual([...SHORTCUT_SLOT_IDS])

    const suggestedKeyEntries = Object.entries(cmds).filter(
      ([, def]) => def.suggested_key != null,
    )
    expect(suggestedKeyEntries.map(([id]) => id)).toEqual([
      "slot_1",
      "slot_2",
      "slot_3",
    ])
    expect(suggestedKeyEntries.length).toBeLessThanOrEqual(4)
  })

  it("includes all 8 shortcut slots in DefaultSettings", () => {
    expect(DefaultSettings.shortcuts.shortcuts.map((s) => s.id)).toEqual([
      ...SHORTCUT_SLOT_IDS,
    ])
  })

  it("preserves existing slot_1..slot_3 assignments and appends missing slot_4..slot_8", () => {
    const existing = [
      {
        id: "slot_1",
        commandId: "cmd-a",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
      },
      {
        id: "slot_2",
        commandId: "cmd-b",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
      },
      {
        id: "slot_3",
        commandId: "cmd-c",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
      },
    ]

    const merged = mergeShortcutSlots(existing)

    expect(merged).toHaveLength(8)
    expect(merged.slice(0, 3)).toEqual(existing)
    for (let i = 3; i < 8; i++) {
      expect(merged[i]).toEqual({
        id: `slot_${i + 1}`,
        commandId: SHORTCUT_PLACEHOLDER,
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
      })
    }
    // Does not mutate input array
    expect(existing).toHaveLength(3)
  })

  it("keeps unexpected legacy entries without silently dropping them", () => {
    const legacy = [
      {
        id: "custom_legacy",
        commandId: "cmd-legacy",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
      },
    ]
    const merged = mergeShortcutSlots(legacy)
    expect(merged.some((s) => s.id === "custom_legacy")).toBe(true)
    expect(merged).toHaveLength(9)
  })
})
