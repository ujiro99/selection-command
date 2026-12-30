import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"

/**
 * When text was last selected and the menu last shown on a web page (epoch
 * ms). Kept only in the session storage: the options page sends how long ago
 * each was, to tell users who open it because the menu did not appear after
 * they selected text. Never the text or the page.
 */
export type SelectionActivity = {
  selectedAt?: number
  menuShownAt?: number
}

type ActivityKind = keyof SelectionActivity

// Selections fire many events while dragging, so writes are throttled.
const WRITE_INTERVAL_MS = 1000

const lastWrites: Record<ActivityKind, number> = {
  selectedAt: 0,
  menuShownAt: 0,
}

// The options and onboarding pages select text too, but only web pages
// matter here.
const isExtensionPage = (): boolean =>
  globalThis.location?.protocol === "chrome-extension:"

/**
 * Record that text was selected or the menu was shown on this page. Never
 * rejects.
 */
export function recordSelectionActivity(kind: ActivityKind): void {
  if (isExtensionPage()) return
  const now = Date.now()
  if (now - lastWrites[kind] < WRITE_INTERVAL_MS) return
  lastWrites[kind] = now
  const onError = (e: unknown) =>
    console.debug("Failed to record selection activity:", e)
  try {
    Promise.resolve(
      Storage.update<SelectionActivity | null>(
        SESSION_STORAGE_KEY.SELECTION_ACTIVITY,
        (current) => ({ ...(current ?? {}), [kind]: now }),
      ),
    ).catch(onError)
  } catch (e) {
    onError(e)
  }
}

/** Read the last selection and menu times. Never rejects. */
export async function readSelectionActivity(): Promise<SelectionActivity> {
  try {
    return (
      (await Storage.get<SelectionActivity | null>(
        SESSION_STORAGE_KEY.SELECTION_ACTIVITY,
      )) ?? {}
    )
  } catch (e) {
    console.debug("Failed to read selection activity:", e)
    return {}
  }
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  reset: () => {
    lastWrites.selectedAt = 0
    lastWrites.menuShownAt = 0
  },
}
