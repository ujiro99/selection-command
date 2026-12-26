import { describe, it, expect } from "vitest"
import { toCommandOptions } from "../commandOptions"
import { OPEN_MODE } from "@/const"
import type { Command, CommandFolder } from "@/types"

const folder = {
  id: "f1",
  title: "Folder",
  iconUrl: "folder.png",
} as CommandFolder
const commands = [
  { id: "c1", title: "In folder", iconUrl: "1.png", parentFolderId: "f1" },
  { id: "c2", title: "At root", iconUrl: "2.png" },
].map((c) => ({ ...c, openMode: OPEN_MODE.POPUP })) as Command[]

describe("toCommandOptions", () => {
  it("CO-01: 正常系: フォルダ階層とアイコンを持つ選択肢を返し、フォルダは選択不可にする", () => {
    expect(toCommandOptions(commands, [folder])).toMatchObject([
      { value: "f1", level: 0, iconUrl: "folder.png", isGroup: true },
      { value: "c1", level: 1, iconUrl: "1.png" },
      { value: "c2", level: 0, iconUrl: "2.png" },
    ])
  })
})
