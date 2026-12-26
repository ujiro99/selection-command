import type { SelectOptionType } from "@/components/option/field/SelectField"
import {
  toCommandTree,
  toFlatten,
  calcLevel,
} from "@/services/option/commandTree"
import type { Command, CommandFolder } from "@/types"

/**
 * Creates the options of a SelectField that chooses a command, listed with
 * their icons in the folder hierarchy. Folders are shown but not selectable.
 */
export const toCommandOptions = (
  commands: Command[],
  folders: CommandFolder[],
  createNameRender?: (command: Command) => SelectOptionType["nameRender"],
): SelectOptionType[] =>
  toFlatten(toCommandTree(commands, folders)).map(({ content }) => {
    if ("openMode" in content) {
      const command = content as Command
      return {
        name: command.title,
        value: command.id,
        iconUrl: command.iconUrl,
        nameRender: createNameRender?.(command),
        level: calcLevel(command, folders),
      }
    }
    const folder = content as CommandFolder
    return {
      name: folder.title,
      value: folder.id,
      iconUrl: folder.iconUrl,
      iconSvg: folder.iconSvg,
      level: calcLevel(folder, folders),
      isGroup: true,
    }
  })
