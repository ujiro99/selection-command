import { afterEach, describe, expect, it, vi } from "vitest"
import { Storage, STORAGE_KEY } from "../storage"
import { BaseStorage } from "../storage/index"

describe("Storage.hasSyncCommands", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const mockSavedKeys = (keys: STORAGE_KEY[]) =>
    vi
      .spyOn(BaseStorage, "has")
      .mockImplementation(async (key) => keys.includes(key as STORAGE_KEY))

  it("SHC-01: returns true when the command metadata is synced", async () => {
    mockSavedKeys([STORAGE_KEY.SYNC_COMMAND_METADATA])
    expect(await Storage.hasSyncCommands()).toBe(true)
  })

  it("SHC-02: returns false when commands are synced only in the legacy format", async () => {
    // loadCommands does not read the legacy format, so the defaults are saved.
    mockSavedKeys([STORAGE_KEY.COMMAND_COUNT])
    expect(await Storage.hasSyncCommands()).toBe(false)
  })

  it("SHC-03: returns false when no commands are synced", async () => {
    mockSavedKeys([STORAGE_KEY.USER])
    expect(await Storage.hasSyncCommands()).toBe(false)
  })
})
