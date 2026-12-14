import type { Command, ShortcutSettings, UserSettings } from "@/types"
import { STORAGE_KEY } from "./const"

// Accept the reader so backups never import the Storage facade that creates them.
export async function readUserSettings(
  storage: {
    get<T>(key: STORAGE_KEY): Promise<T>
    getCommands(): Promise<Command[]>
  },
  useLegacyCommands = false,
) {
  const [user, storedCommands, shortcuts] = await Promise.all([
    storage.get<UserSettings>(STORAGE_KEY.USER),
    storage.getCommands(),
    storage.get<ShortcutSettings>(STORAGE_KEY.SHORTCUTS),
  ])
  const commands =
    useLegacyCommands && !storedCommands.length
      ? (user?.commands ?? [])
      : storedCommands
  const settings: UserSettings = {
    ...user,
    commands,
    folders: user?.folders ?? [],
    shortcuts: shortcuts ?? user?.shortcuts,
  }
  return { settings, hasUserSettings: !!user }
}
