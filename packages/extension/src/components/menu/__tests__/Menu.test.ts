import { describe, it, expect, vi } from "vitest"
import { OPEN_MODE, DRAG_OPEN_MODE, ROOT_FOLDER } from "@/const"
import type { Command } from "@/types"

vi.mock("@/hooks/useSettingsWithImageCache", () => ({
  useSettingsWithImageCache: vi.fn(),
}))

import { mergeExtraCommands } from "../Menu"

const cmd = (id: string, extra: Partial<Command> = {}): Command =>
  ({
    id,
    title: id,
    iconUrl: "",
    openMode: OPEN_MODE.POPUP,
    searchUrl: "https://example.com/?q=%s",
    ...extra,
  }) as Command

const ids = (commands: Command[]) => commands.map((c) => c.id)

describe("mergeExtraCommands", () => {
  it("MN-01: returns the commands as they are without extras", () => {
    const commands = [cmd("a")]
    expect(mergeExtraCommands(commands, undefined)).toBe(commands)
    expect(mergeExtraCommands(commands, [])).toBe(commands)
  })

  it("MN-02: inserts extras right after the first root command", () => {
    const commands = [
      cmd("in-folder", { parentFolderId: "f1" }),
      cmd("google", { parentFolderId: ROOT_FOLDER }),
      cmd("other"),
    ]
    expect(ids(mergeExtraCommands(commands, [cmd("extra")]))).toEqual([
      "in-folder",
      "google",
      "extra",
      "other",
    ])
  })

  it("MN-03: skips link commands when looking for the first root command", () => {
    const commands = [
      cmd("link", { openMode: DRAG_OPEN_MODE.PREVIEW_POPUP }),
      cmd("google"),
    ]
    expect(ids(mergeExtraCommands(commands, [cmd("extra")]))).toEqual([
      "link",
      "google",
      "extra",
    ])
  })

  it("MN-04: puts extras first when no root command exists", () => {
    const commands = [cmd("in-folder", { parentFolderId: "f1" })]
    expect(ids(mergeExtraCommands(commands, [cmd("extra")]))).toEqual([
      "extra",
      "in-folder",
    ])
  })

  it("MN-05: skips extras the user already has", () => {
    const commands = [cmd("google"), cmd("extra")]
    expect(mergeExtraCommands(commands, [cmd("extra")])).toBe(commands)
  })
})
