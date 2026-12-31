import DefaultSettings from "../option/defaultSettings"
import {
  KEY,
  CMD_KEY,
  CMD_LOCAL_KEY,
  STORAGE_KEY,
  LOCAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  CMD_PREFIX,
} from "./const"
import { DEFAULT_PRIVACY_SETTINGS } from "@/services/analyticsSetting"

const SYNC_DEBOUNCE_DELAY = 10

let syncSetTimeout: NodeJS.Timeout | null = null
let syncSetResolves: (() => void)[] = []
let syncSetData = new Map<string, unknown>()
// Serializes writes so that a later batch never lands before an earlier one.
let syncSetLastWrite: Promise<void> = Promise.resolve()

export const cmdSyncKey = (idx: number): CMD_KEY => `${CMD_PREFIX}${idx}`

export const cmdLocalKey = (idx: number): CMD_LOCAL_KEY =>
  `${CMD_PREFIX}local-${idx}`

const writeSyncBatch = async (
  data: Record<string, unknown>,
  resolves: (() => void)[],
) => {
  try {
    await chrome.storage.sync.set(data)
  } catch (error) {
    console.error(error)
  } finally {
    resolves.forEach((res) => res())
  }
}

const flushSyncSet = () => {
  // Detach the current batch so that data added during the write
  // is kept for the next batch instead of being cleared.
  const dataToSet = Object.fromEntries(syncSetData)
  const resolves = syncSetResolves
  syncSetData = new Map()
  syncSetResolves = []
  syncSetTimeout = null

  // writeSyncBatch never rejects, so the chain keeps running after a failure.
  syncSetLastWrite = syncSetLastWrite.then(() =>
    writeSyncBatch(dataToSet, resolves),
  )
}

export const debouncedSyncSet = (
  data: Record<string, unknown>,
): Promise<void> => {
  return new Promise((resolve) => {
    if (syncSetTimeout != null) {
      clearTimeout(syncSetTimeout)
    }

    Object.entries(data).forEach(([key, value]) => {
      syncSetData.set(key, value)
    })

    syncSetResolves.push(resolve)
    syncSetTimeout = setTimeout(flushSyncSet, SYNC_DEBOUNCE_DELAY)
  })
}

const DEFAULT_COUNT = -1

const DEFAULTS = {
  [STORAGE_KEY.USER]: DefaultSettings,
  [STORAGE_KEY.COMMAND_COUNT]: DEFAULT_COUNT,
  [STORAGE_KEY.USER_STATS]: {
    commandExecutionCount: 0,
    hasShownReviewRequest: false,
    hasDismissedPromptHistoryBanner: false,
    hasShownHubShareToast: false,
    hasShownOnboarding: false,
  },
  [STORAGE_KEY.SHORTCUTS]: {
    shortcuts: [],
  },
  [STORAGE_KEY.SYNC_COMMAND_METADATA]: null,
  [STORAGE_KEY.PRIVACY]: DEFAULT_PRIVACY_SETTINGS,
  [LOCAL_STORAGE_KEY.CACHES]: {
    images: {},
  },
  [LOCAL_STORAGE_KEY.CLIENT_ID]: "",
  [LOCAL_STORAGE_KEY.MIGRATION_STATUS]: null,
  [LOCAL_STORAGE_KEY.COMMANDS_BACKUP]: null,
  [LOCAL_STORAGE_KEY.DAILY_COMMANDS_BACKUP]: null,
  [LOCAL_STORAGE_KEY.WEEKLY_COMMANDS_BACKUP]: null,
  [LOCAL_STORAGE_KEY.LOCAL_COMMAND_METADATA]: null,
  [LOCAL_STORAGE_KEY.GLOBAL_COMMAND_METADATA]: null,
  [LOCAL_STORAGE_KEY.HUB_USER]: null,
  [LOCAL_STORAGE_KEY.HUB_REGISTERED]: false,
  [LOCAL_STORAGE_KEY.EXPERIMENTS]: {},
  [LOCAL_STORAGE_KEY.EXCHANGE_RATES]: null,
  [LOCAL_STORAGE_KEY.INSTALLED_VERSION]: null,
  [LOCAL_STORAGE_KEY.ICON_COLOR_ANSWERS]: null,
  [LOCAL_STORAGE_KEY.INSTALLED_AT]: null,
  [LOCAL_STORAGE_KEY.OPTION_PAGE_OPENED]: false,
  [SESSION_STORAGE_KEY.SERVICE_WORKER_DATA]: {},
  [SESSION_STORAGE_KEY.SESSION_DATA]: null,
  [SESSION_STORAGE_KEY.MESSAGE_QUEUE]: [],
  [SESSION_STORAGE_KEY.PA_RECORDING]: [],
  [SESSION_STORAGE_KEY.PA_RUNNING]: {},
  [SESSION_STORAGE_KEY.PA_CONTEXT]: {},
  [SESSION_STORAGE_KEY.PA_RECORDER_OPTION]: {},
  [SESSION_STORAGE_KEY.TMP_CAPTURES]: {},
  [SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING]: null,
  [SESSION_STORAGE_KEY.SIDE_PANEL_HOST_TABS]: [],
  [SESSION_STORAGE_KEY.DEV_TOOLS_ENABLED]: false,
  [SESSION_STORAGE_KEY.HOVER_CARD_WINDOW]: null,
  [SESSION_STORAGE_KEY.HOVER_CARD_HOVER_WINDOW]: null,
  [SESSION_STORAGE_KEY.EXCHANGE_RATES_FAILED_AT]: null,
  [SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE]: null,
  [SESSION_STORAGE_KEY.LAST_SELECTED_AT]: null,
  [SESSION_STORAGE_KEY.LAST_MENU_SHOWN_AT]: null,
} as const

const isContextInvalidated = (error: unknown): boolean =>
  error instanceof Error &&
  error.message.includes("Extension context invalidated")

// chrome.storage.session rejects content scripts until the service worker
// grants them access. Right after the browser starts, content scripts in
// restored tabs can run before it does.
const isSessionAccessDenied = (error: unknown): boolean =>
  error instanceof Error &&
  error.message.includes("Access to storage is not allowed from this context")

// Delays between the attempts while waiting for the access to be granted.
export const SESSION_ACCESS_RETRY_DELAYS_MS = [100, 300, 1000]

// Retry an operation on the session storage until it becomes accessible.
// Other areas are never restricted this way, so they run once.
// A denied read must not fall back to the default value: callers that read,
// modify and write back would then overwrite the saved value once the
// access is granted. If it is still denied after the retries, the error is
// thrown, so a grant that never comes is still reported.
const withSessionAccessRetry = async <T>(
  area: chrome.storage.StorageArea,
  op: () => Promise<T>,
): Promise<T> => {
  if (area !== chrome.storage.session) return op()
  for (const delay of SESSION_ACCESS_RETRY_DELAYS_MS) {
    try {
      return await op()
    } catch (error) {
      if (!isSessionAccessDenied(error)) throw error
      console.debug("Session storage not accessible yet, retrying")
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  return op()
}

const detectStorageArea = (key: KEY): chrome.storage.StorageArea => {
  if (Object.values(STORAGE_KEY).includes(key)) {
    return chrome.storage.sync
  }
  if (Object.values(LOCAL_STORAGE_KEY).includes(key as LOCAL_STORAGE_KEY)) {
    return chrome.storage.local
  }
  if (Object.values(SESSION_STORAGE_KEY).includes(key as SESSION_STORAGE_KEY)) {
    return chrome.storage.session
  }

  // Handle dynamic command keys
  if (typeof key === "string") {
    if (key.startsWith(CMD_PREFIX)) {
      // Command keys: cmd-0, cmd-1, cmd-local-0, cmd-local-1, etc.
      return key.includes("local-") ? chrome.storage.local : chrome.storage.sync
    }
  }

  throw new Error("Invalid Storage Key")
}

export type ChangedCallback<T> = (newVal: T, oldVal: T) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const changedCallbacks = {} as { [key: string]: ChangedCallback<any>[] }

chrome.storage.onChanged.addListener((changes) => {
  for (const [k, { oldValue, newValue }] of Object.entries(changes)) {
    for (const [kk, callbacks] of Object.entries(changedCallbacks)) {
      if (k === kk) callbacks.forEach((cb) => cb(newValue, oldValue))
    }
  }
})

type UpdateFunc<T> = (currentVal: T) => T

export const BaseStorage = {
  get: async <T>(key: KEY): Promise<T> => {
    const area = detectStorageArea(key)
    const hasDefault = key in DEFAULTS
    const getDefault = () =>
      (hasDefault
        ? structuredClone(DEFAULTS[key as keyof typeof DEFAULTS])
        : undefined) as T
    try {
      const result = await withSessionAccessRetry(area, () =>
        area.get(`${key}`),
      )
      const value = result[key]
      // For dynamic keys (like command keys), return the raw value or undefined
      // For static keys, use the default value from DEFAULTS
      if (value == null) {
        return getDefault()
      }
      return value as T
    } catch (error) {
      if (isContextInvalidated(error)) {
        console.debug("Extension context invalidated, ignoring storage get")
        return getDefault()
      }
      throw error
    }
  },

  /**
   * Whether a value is saved for the key. Unlike get, it does not fall back
   * to the default value.
   */
  has: async (key: KEY): Promise<boolean> => {
    const area = detectStorageArea(key)
    const result = await area.get(`${key}`)
    return result[key] != null
  },

  set: async <T>(key: KEY, value: T): Promise<boolean> => {
    const area = detectStorageArea(key)
    try {
      if (area === chrome.storage.sync) {
        await debouncedSyncSet({ [key.toString()]: value })
      } else {
        await withSessionAccessRetry(area, () => area.set({ [key]: value }))
      }
      return true
    } catch (error) {
      if (isContextInvalidated(error)) {
        console.debug("Extension context invalidated, ignoring storage set")
        return false
      }
      throw error
    }
  },

  update: async <T>(key: KEY, updater: UpdateFunc<T>): Promise<boolean> => {
    const data = await BaseStorage.get<T>(key)
    const newData = updater(data)
    return await BaseStorage.set(key, newData)
  },

  remove: (key: KEY): Promise<boolean | chrome.runtime.LastError> => {
    return new Promise((resolve, reject) => {
      const area = detectStorageArea(key)
      area.remove(`${key}`, () => {
        if (chrome.runtime.lastError != null) {
          reject(chrome.runtime.lastError)
        } else {
          resolve(true)
        }
      })
    })
  },

  addListener: <T>(key: KEY, cb: ChangedCallback<T>) => {
    changedCallbacks[key] = changedCallbacks[key] ?? []
    changedCallbacks[key].push(cb)

    return () => {
      BaseStorage.removeListener(key, cb)
    }
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  removeListener: (key: KEY, cb: ChangedCallback<any>) => {
    changedCallbacks[key] = changedCallbacks[key]?.filter((f) => f !== cb)
  },
}
