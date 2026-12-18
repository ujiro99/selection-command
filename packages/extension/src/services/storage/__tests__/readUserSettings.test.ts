import { describe, expect, it, vi } from "vitest"
import { STORAGE_KEY } from "../const"
import { readUserSettings } from "../readUserSettings"

const legacy = {
  commands: [{ id: "old" }],
  shortcuts: { shortcuts: [{ id: "s" }] },
}

function reader(user?: typeof legacy, shortcuts?: { shortcuts: [] }) {
  return {
    get: vi
      .fn()
      .mockImplementation(async (key: STORAGE_KEY) =>
        key === STORAGE_KEY.USER ? user : shortcuts,
      ),
    getCommands: vi.fn().mockResolvedValue([]),
  }
}

describe("readUserSettings", () => {
  it("RUS-01: keeps stored commands when USER is missing", async () => {
    const storage = reader()
    storage.getCommands.mockResolvedValue([{ id: "stored" }])
    expect(await readUserSettings(storage)).toMatchObject({
      hasUserSettings: false,
      settings: { commands: [{ id: "stored" }], folders: [] },
    })
  })

  it("RUS-02: only falls back to legacy commands when requested", async () => {
    const storage = reader(legacy)
    expect((await readUserSettings(storage)).settings.commands).toEqual([])
    expect((await readUserSettings(storage, true)).settings.commands).toEqual(
      legacy.commands,
    )
  })

  it("RUS-03: preserves an explicitly cleared shortcut list", async () => {
    const cleared = { shortcuts: [] } as const
    const result = await readUserSettings(reader(legacy, { shortcuts: [] }))
    expect(result.settings.shortcuts).toEqual(cleared)
    expect((await readUserSettings(reader(legacy))).settings.shortcuts).toEqual(
      legacy.shortcuts,
    )
  })
})
