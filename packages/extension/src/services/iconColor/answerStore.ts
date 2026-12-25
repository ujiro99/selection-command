import { VERSION } from "@/const"
import { isDataUrl } from "@/lib/dataUrl"
import type { IconColorQuery } from "@/services/ipc"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"

/**
 * Answers of the service worker on whether an icon keeps its own colors, saved
 * so that a page can read them without waking the worker up (#675).
 */
export type IconColorAnswers = {
  /**
   * The extension version that decided the answers. They are discarded on
   * update, as the check or its Public Suffix List may have changed.
   */
  version: string
  answers: Record<string, boolean>
}

/** Upper bound of the saved answers, so edited icons cannot pile up forever. */
export const SAVED_ANSWERS_LIMIT = 1000

export const iconColorQueryKey = ({ url, targetUrl }: IconColorQuery) =>
  `${url ?? ""}\n${targetUrl ?? ""}`

/**
 * Whether the answer depends on the URL at all. An icon that is missing or
 * embedded as a data URL never keeps its colors, so it is neither asked about
 * nor saved: a data URL would make a very large key.
 */
export const needsIconColorAnswer = ({ url }: IconColorQuery): boolean =>
  !!url && !isDataUrl(url)

/** Returns the saved answers by query key, or none if they are outdated. */
export const loadIconColorAnswers = async (): Promise<
  Record<string, boolean>
> => {
  const saved = await Storage.get<IconColorAnswers | null>(
    LOCAL_STORAGE_KEY.ICON_COLOR_ANSWERS,
  )
  return saved?.version === VERSION ? saved.answers : {}
}

const mergeAnswers = async (added: Record<string, boolean>) => {
  const saved = await loadIconColorAnswers()
  if (Object.entries(added).every(([key, value]) => saved[key] === value)) {
    return
  }
  const merged = { ...saved, ...added }
  // chrome.storage does not keep the insertion order, so the oldest answers
  // cannot be told apart. Start over; the ones still in use are asked again.
  const answers =
    Object.keys(merged).length > SAVED_ANSWERS_LIMIT ? added : merged
  await Storage.set<IconColorAnswers>(LOCAL_STORAGE_KEY.ICON_COLOR_ANSWERS, {
    version: VERSION,
    answers,
  })
}

// Serializes the read-modify-write, so that answers to pages that ask at the
// same time do not overwrite each other.
let lastSave: Promise<void> = Promise.resolve()

/** Adds the answers to the saved ones. Call it only in the service worker. */
export const saveIconColorAnswers = (
  queries: IconColorQuery[],
  results: boolean[],
): Promise<void> => {
  const added: Record<string, boolean> = {}
  queries.forEach((query, i) => {
    if (needsIconColorAnswer(query)) {
      added[iconColorQueryKey(query)] = results[i]
    }
  })
  lastSave = lastSave
    .then(() => mergeAnswers(added))
    .catch((e) => console.warn("Failed to save icon color answers", e))
  return lastSave
}
