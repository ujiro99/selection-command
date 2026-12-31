import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"

/**
 * How the options page was opened, sent as `open_source` of
 * option_screen_opened. Tells users who pressed the toolbar icon to find out
 * what the extension does from those who came to change a setting.
 */
export const OPTION_OPEN_SOURCE = {
  TOOLBAR_ICON: "toolbar_icon",
  ONBOARDING_COMPLETE: "onboarding_complete",
  MENU_ITEM: "menu_item",
  HOVER_CARD: "hover_card",
  ADD_PAGE_RULE: "add_page_rule",
  HUB: "hub",
  HUB_EDIT: "hub_edit",
  // Reloaded, typed in, or opened from chrome://extensions.
  DIRECT: "direct",
} as const

export type OptionOpenSource =
  (typeof OPTION_OPEN_SOURCE)[keyof typeof OPTION_OPEN_SOURCE]

type StoredOpenSource = {
  source: OptionOpenSource
  at: number
}

// A recorded source older than this is not the one of the page being loaded.
const OPEN_SOURCE_TTL_MS = 10_000

/**
 * Record how the options page is about to be opened. The page reads it on
 * load (consumeOptionOpenSource). It is passed through the session storage,
 * not the URL, since a URL parameter would reload an options page tab that
 * is already open.
 */
export async function recordOptionOpenSource(
  source: OptionOpenSource,
): Promise<void> {
  try {
    await Storage.set<StoredOpenSource>(
      SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE,
      {
        source,
        at: Date.now(),
      },
    )
  } catch (e) {
    console.warn("Failed to record the option page open source:", e)
  }
}

export async function clearOptionOpenSource(): Promise<void> {
  try {
    await Storage.remove(SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE)
  } catch (e) {
    console.warn("Failed to clear the option page open source:", e)
  }
}

/**
 * Read and clear how the options page was opened. Returns DIRECT when
 * nothing recent was recorded.
 */
export async function consumeOptionOpenSource(): Promise<OptionOpenSource> {
  try {
    const stored = await Storage.get<StoredOpenSource | null>(
      SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE,
    )
    if (stored == null) return OPTION_OPEN_SOURCE.DIRECT
    await clearOptionOpenSource()
    const age = Date.now() - stored.at
    return age >= 0 && age <= OPEN_SOURCE_TTL_MS
      ? stored.source
      : OPTION_OPEN_SOURCE.DIRECT
  } catch (e) {
    console.warn("Failed to read the option page open source:", e)
    return OPTION_OPEN_SOURCE.DIRECT
  }
}
