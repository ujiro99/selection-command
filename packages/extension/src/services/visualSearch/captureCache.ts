import type { ViewportRect } from "./geometry"

/** Default lifetime of a captured region blob before automatic eviction. */
export const CAPTURE_CACHE_TTL_MS = 60_000

export interface CachedCapture {
  readonly captureId: string
  readonly tabId: number
  readonly blob: Blob
  readonly width: number
  readonly height: number
  readonly region: ViewportRect
  readonly createdAt: number
}

export interface CachedSnapshot {
  readonly snapshotId: string
  readonly tabId: number
  readonly dataUrl: string
  readonly createdAt: number
}

interface InternalEntry extends CachedCapture {
  timer: ReturnType<typeof setTimeout>
}

interface InternalSnapshot extends CachedSnapshot {
  timer: ReturnType<typeof setTimeout>
}

// In-memory only: after MV3 service worker suspension, entries are gone and
// callers gracefully receive `null` from getCapture/consumeCapture/consumeSnapshot.
const entriesById = new Map<string, InternalEntry>()
const activeCaptureIdByTab = new Map<number, string>()
const snapshotsById = new Map<string, InternalSnapshot>()
const activeSnapshotIdByTab = new Map<number, string>()

let nextId = 1

const generateCaptureId = (): string => {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${nextId++}`
  return `vs-capture-${random}`
}

const generateSnapshotId = (): string => {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${nextId++}`
  return `vs-snapshot-${random}`
}

const deleteSnapshot = (snapshotId: string): void => {
  const entry = snapshotsById.get(snapshotId)
  if (!entry) return
  clearTimeout(entry.timer)
  snapshotsById.delete(snapshotId)
  if (activeSnapshotIdByTab.get(entry.tabId) === snapshotId) {
    activeSnapshotIdByTab.delete(entry.tabId)
  }
}

const deleteEntry = (captureId: string): void => {
  const entry = entriesById.get(captureId)
  if (!entry) return
  clearTimeout(entry.timer)
  entriesById.delete(captureId)
  if (activeCaptureIdByTab.get(entry.tabId) === captureId) {
    activeCaptureIdByTab.delete(entry.tabId)
  }
}

const isExpired = (entry: InternalEntry, now: number, ttlMs: number): boolean =>
  now - entry.createdAt >= ttlMs

/**
 * Store a cropped capture for a tab, replacing any older capture for the same
 * tab so stale screenshots cannot be reused accidentally.
 */
export const storeCapture = (
  input: Omit<CachedCapture, "captureId" | "createdAt">,
  ttlMs: number = CAPTURE_CACHE_TTL_MS,
): CachedCapture => {
  clearTabCaptures(input.tabId)

  const captureId = generateCaptureId()
  const createdAt = Date.now()
  const timer = setTimeout(() => {
    deleteEntry(captureId)
  }, ttlMs)

  const entry: InternalEntry = {
    captureId,
    tabId: input.tabId,
    blob: input.blob,
    width: input.width,
    height: input.height,
    region: input.region,
    createdAt,
    timer,
  }

  entriesById.set(captureId, entry)
  activeCaptureIdByTab.set(input.tabId, captureId)

  return {
    captureId: entry.captureId,
    tabId: entry.tabId,
    blob: entry.blob,
    width: entry.width,
    height: entry.height,
    region: entry.region,
    createdAt: entry.createdAt,
  }
}

/**
 * Look up a cached capture if it exists, has not expired, and belongs to
 * `expectedTabId`. Returns `null` when missing, expired, or tab-mismatched.
 */
export const getCapture = (
  captureId: string,
  expectedTabId: number,
  ttlMs: number = CAPTURE_CACHE_TTL_MS,
): CachedCapture | null => {
  const entry = entriesById.get(captureId)
  if (!entry) return null
  if (isExpired(entry, Date.now(), ttlMs)) {
    deleteEntry(captureId)
    return null
  }
  if (entry.tabId !== expectedTabId) {
    return null
  }
  return {
    captureId: entry.captureId,
    tabId: entry.tabId,
    blob: entry.blob,
    width: entry.width,
    height: entry.height,
    region: entry.region,
    createdAt: entry.createdAt,
  }
}

/**
 * Retrieve and remove a cached capture in one step.
 */
export const consumeCapture = (
  captureId: string,
  expectedTabId: number,
  ttlMs: number = CAPTURE_CACHE_TTL_MS,
): CachedCapture | null => {
  const capture = getCapture(captureId, expectedTabId, ttlMs)
  if (!capture) return null
  deleteEntry(captureId)
  return capture
}

/**
 * Store a full-viewport snapshot data URL for a tab before region selection.
 */
export const storeSnapshot = (
  input: { tabId: number; dataUrl: string },
  ttlMs: number = CAPTURE_CACHE_TTL_MS,
): CachedSnapshot => {
  const prevId = activeSnapshotIdByTab.get(input.tabId)
  if (prevId) deleteSnapshot(prevId)

  const snapshotId = generateSnapshotId()
  const createdAt = Date.now()
  const timer = setTimeout(() => {
    deleteSnapshot(snapshotId)
  }, ttlMs)

  const entry: InternalSnapshot = {
    snapshotId,
    tabId: input.tabId,
    dataUrl: input.dataUrl,
    createdAt,
    timer,
  }
  snapshotsById.set(snapshotId, entry)
  activeSnapshotIdByTab.set(input.tabId, snapshotId)

  return {
    snapshotId: entry.snapshotId,
    tabId: entry.tabId,
    dataUrl: entry.dataUrl,
    createdAt: entry.createdAt,
  }
}

/**
 * Retrieve and remove a cached viewport snapshot in one step.
 */
export const consumeSnapshot = (
  snapshotId: string,
  expectedTabId: number,
  ttlMs: number = CAPTURE_CACHE_TTL_MS,
): CachedSnapshot | null => {
  const entry = snapshotsById.get(snapshotId)
  if (!entry) return null
  if (Date.now() - entry.createdAt >= ttlMs || entry.tabId !== expectedTabId) {
    if (Date.now() - entry.createdAt >= ttlMs) deleteSnapshot(snapshotId)
    return null
  }
  deleteSnapshot(snapshotId)
  return {
    snapshotId: entry.snapshotId,
    tabId: entry.tabId,
    dataUrl: entry.dataUrl,
    createdAt: entry.createdAt,
  }
}

/**
 * Invalidate and remove any capture or snapshot associated with the given tab.
 */
export const clearTabCaptures = (tabId: number): void => {
  const captureId = activeCaptureIdByTab.get(tabId)
  if (captureId) {
    deleteEntry(captureId)
  }
  const snapshotId = activeSnapshotIdByTab.get(tabId)
  if (snapshotId) {
    deleteSnapshot(snapshotId)
  }
}

/**
 * Clear all cached captures and snapshots and cancel all pending expiry timers.
 */
export const clearAllCaptures = (): void => {
  for (const captureId of [...entriesById.keys()]) {
    deleteEntry(captureId)
  }
  activeCaptureIdByTab.clear()
  for (const snapshotId of [...snapshotsById.keys()]) {
    deleteSnapshot(snapshotId)
  }
  activeSnapshotIdByTab.clear()
}
