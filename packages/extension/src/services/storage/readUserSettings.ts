import type { Command, ShortcutSettings, UserSettings } from "@/types"
import { STORAGE_KEY } from "./const"

/**
 * Read persisted settings without migration or option commands.
 * @param storage Injected to avoid importing the facade that creates backup managers.
 * @param useLegacyCommands Fall back to USER.commands when command storage is empty.
 */
export async function readUserSettings(
  storage: {
    get<T>(key: STORAGE_KEY): Promise<T>
    getCommands(): Promise<Command[]>
  },
  useLegacyCommands = false,
): Promise<{ settings: UserSettings; hasUserSettings: boolean }> {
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
    // An explicit empty shortcut list wins over any legacy copy in USER.
    shortcuts: shortcuts ?? user?.shortcuts,
  }
  return { settings, hasUserSettings: !!user }
}
