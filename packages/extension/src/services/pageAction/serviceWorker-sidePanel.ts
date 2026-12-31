import {
  TabCommand,
  ExecPageAction,
  IpcNoReplyError,
  PortReply,
  SidePanelPendingAction,
} from "@/services/ipc"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { readClipboard } from "@/services/chrome"
import {
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_OPEN_MODE,
} from "@/const"
import { generateRandomID, sleep } from "@/lib/utils"
import type { PageActionStep } from "@/types"
import { getStepReplyTimeout } from "./status"
import { withClearBeforeIfPossible } from "./helper"

/**
 * Run page action steps through a long-lived port connection.
 * Used for side panel pages which cannot be reached via chrome.tabs.sendMessage
 * because side panels have no tab.id from the messaging API's perspective.
 * The side panel content script routes port messages to the same execPageAction
 * listeners registered by usePageActionRunner via Ipc.bridgePortToListeners().
 */
export const runViaPort = (
  port: chrome.runtime.Port,
  param: SidePanelPendingAction,
): void => {
  const {
    steps,
    selectedText,
    srcUrl,
    clipboardText,
    pageHtml,
    selectionHtml,
    userVariables,
  } = param
  // Scoped strictly to this side-panel session; released in `finally`.
  let sessionCapturedImage = param.capturedImage

  const executeStep = (
    step: PageActionStep,
  ): Promise<ExecPageAction.Return> => {
    // pageHtml/selectionHtml can be up to ~1MB; only include them for the
    // step that actually consumes them to avoid posting that payload for
    // every step in the sequence.
    const isFilePaste = step.param.type === PAGE_ACTION_EVENT.filePaste
    const stepPageHtml = isFilePaste ? pageHtml : undefined
    const stepSelectionHtml = isFilePaste ? selectionHtml : undefined
    const stepCapturedImage = isFilePaste ? sessionCapturedImage : undefined

    const messageParam = {
      step,
      srcUrl,
      selectedText,
      clipboardText,
      openMode: PAGE_ACTION_OPEN_MODE.TAB,
      userVariables: userVariables || [],
      pageHtml: stepPageHtml,
      selectionHtml: stepSelectionHtml,
      capturedImage: stepCapturedImage,
    }

    return new Promise<ExecPageAction.Return>((resolve, reject) => {
      const id = generateRandomID()

      // Navigate causes immediate port disconnect - resolve after posting without waiting for response
      if (step.param.type === PAGE_ACTION_CONTROL.navigate) {
        port.postMessage({
          command: TabCommand.execPageAction,
          id,
          param: messageParam,
        })
        resolve({ result: true })
        return
      }

      const timeout = setTimeout(() => {
        port.onMessage.removeListener(onMsg)
        reject(new Error(`Timeout executing step: ${step.id}`))
      }, getStepReplyTimeout(step))

      const onMsg = (msg: Record<string, unknown>) => {
        if (msg?.id !== id) return
        if (msg.command === PortReply.response) {
          clearTimeout(timeout)
          port.onMessage.removeListener(onMsg)
          resolve(msg.result as ExecPageAction.Return)
        } else if (msg.command === PortReply.noReply) {
          clearTimeout(timeout)
          port.onMessage.removeListener(onMsg)
          reject(new IpcNoReplyError(TabCommand.execPageAction))
        }
      }
      port.onMessage.addListener(onMsg)

      port.postMessage({
        command: TabCommand.execPageAction,
        id,
        param: messageParam,
      })
    })
  }

  const _run = async () => {
    try {
      // Set when an input step could not take its clear (e.g. a select);
      // the clear then moves to the next input step.
      let clearPending = false
      for (const s of steps) {
        const step = clearPending ? withClearBeforeIfPossible(s) : s
        const delay = step.delayMs ?? 0
        if (delay > 0) {
          await sleep(delay)
        }

        let result: ExecPageAction.Return
        try {
          result = await executeStep(step)
        } catch (e) {
          console.error("Side panel page action step error:", e)
          break
        }

        if (step.param.type === PAGE_ACTION_EVENT.input) {
          clearPending = result.clearDeferred === true
        }

        if (!result.result) {
          console.error(
            "Side panel page action step failed:",
            result.message,
            step,
          )
          break
        }

        // Navigate causes page reload - remaining steps will run after reconnect
        if (step.param.type === PAGE_ACTION_CONTROL.navigate) {
          break
        }

        if (step.param.type === PAGE_ACTION_CONTROL.end) {
          break
        }
      }
    } finally {
      sessionCapturedImage = undefined
    }
  }

  _run()
}

// Map of tabId → retained port for open side panels.
const sidePanelPorts = new Map<number, chrome.runtime.Port>()
// Queue of tabIds waiting for a port connection, keyed by origin (FIFO for same-origin multi-tab).
const originToTabIdQueue = new Map<string, number[]>()
// The tabId most recently registered via registerSidePanelTab, used by handleSidePanelOpened.
let lastOpenedTabId: number | null = null

/**
 * Tab IDs of side panels hosted as tabs (e.g. Vivaldi).
 * Such side panels report sender.tab on connection like normal tabs, so they
 * are registered by the relay page to be told apart. Persisted in session
 * storage because the service worker may stop while the side panel is open.
 */
let sidePanelHostTabIds: Promise<Set<number>> | null = null

const loadSidePanelHostTabIds = (): Promise<Set<number>> => {
  if (!sidePanelHostTabIds) {
    sidePanelHostTabIds = Storage.get<number[]>(
      SESSION_STORAGE_KEY.SIDE_PANEL_HOST_TABS,
    )
      .then((ids) => new Set(ids ?? []))
      .catch((e) => {
        console.warn("Failed to load side panel host tabs:", e)
        return new Set<number>()
      })
  }
  return sidePanelHostTabIds
}

const saveSidePanelHostTabIds = async (ids: Set<number>): Promise<void> => {
  try {
    await Storage.set(SESSION_STORAGE_KEY.SIDE_PANEL_HOST_TABS, [...ids])
  } catch (e) {
    console.warn("Failed to save side panel host tabs:", e)
  }
}

/**
 * Register a tab that hosts a side panel.
 * Called from the relay page before it navigates to the target URL.
 */
export const registerSidePanelHostTab = async (
  tabId: number,
): Promise<void> => {
  const ids = await loadSidePanelHostTabIds()
  if (ids.has(tabId)) return
  ids.add(tabId)
  await saveSidePanelHostTabIds(ids)
}

/**
 * Unregister a tab that hosted a side panel. Called when the tab is removed.
 */
export const unregisterSidePanelHostTab = async (
  tabId: number,
): Promise<void> => {
  const ids = await loadSidePanelHostTabIds()
  if (!ids.delete(tabId)) return
  await saveSidePanelHostTabIds(ids)
}

/**
 * Check whether the tab hosts a side panel.
 */
export const isSidePanelHostTab = async (tabId: number): Promise<boolean> => {
  const ids = await loadSidePanelHostTabIds()
  return ids.has(tabId)
}

/**
 * Called from ActionHelper.openSidePanel when a side panel is about to open.
 * Registers the tab ID so the next port connection from this origin maps to the correct tab.
 */
export const registerSidePanelTab = (tabId: number, url: string): void => {
  lastOpenedTabId = tabId
  try {
    const origin = new URL(url).origin
    const queue = originToTabIdQueue.get(origin) ?? []
    queue.push(tabId)
    originToTabIdQueue.set(origin, queue)
  } catch {
    // ignore invalid URLs
  }
}

/** Reset internal state — for testing only. */
export const resetSidePanelState = (): void => {
  sidePanelPorts.clear()
  originToTabIdQueue.clear()
  lastOpenedTabId = null
  sidePanelHostTabIds = null
}

const PENDING_ACTION_TTL_MS = 60_000

// Serializes async read-modify-write operations on PA_SIDE_PANEL_PENDING so
// concurrent enqueue/dequeue/remove calls cannot interleave and drop entries.
let pendingQueueLock: Promise<unknown> = Promise.resolve()
const withPendingQueueLock = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = pendingQueueLock.then(fn, fn)
  pendingQueueLock = next.catch(() => {})
  return next
}

const isExpiredPending = (
  entry: SidePanelPendingAction | null | undefined,
  now: number,
): boolean =>
  typeof entry?.createdAt === "number" &&
  now - entry.createdAt >= PENDING_ACTION_TTL_MS

const isValidPending = (
  entry: SidePanelPendingAction | null | undefined,
  now: number,
): entry is SidePanelPendingAction =>
  Boolean(entry?.url && entry?.steps?.length && !isExpiredPending(entry, now))

const readPendingQueue = async (): Promise<SidePanelPendingAction[]> => {
  const raw = await Storage.get<
    SidePanelPendingAction | SidePanelPendingAction[] | null
  >(SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING)
  if (!raw) return []
  const items = Array.isArray(raw) ? raw : [raw]
  const now = Date.now()
  const hadExpired = items.some((item) => isExpiredPending(item, now))
  const valid = items.filter((item) => isValidPending(item, now))
  // Prune expired entries immediately so stale image payloads do not linger,
  // without issuing redundant writes for legacy malformed entries.
  if (hadExpired) {
    await writePendingQueue(valid)
  }
  return valid
}

const writePendingQueue = async (
  queue: SidePanelPendingAction[],
): Promise<void> => {
  const value =
    queue.length === 0 ? null : queue.length === 1 ? queue[0] : queue
  await Storage.set(SESSION_STORAGE_KEY.PA_SIDE_PANEL_PENDING, value)
}

/**
 * Enqueue a pending side panel action without silently overwriting existing
 * pending actions from concurrent invocations. Backward-compatible with the
 * single-object storage shape when only one action is queued.
 */
export const enqueuePendingSidePanelAction = (
  action: SidePanelPendingAction,
): Promise<void> =>
  withPendingQueueLock(async () => {
    const queue = await readPendingQueue()
    const stamped: SidePanelPendingAction = {
      ...action,
      createdAt: action.createdAt ?? Date.now(),
    }
    queue.push(stamped)
    await writePendingQueue(queue)
  })

/**
 * Remove a specific pending action (e.g., if sidePanel.setOptions fails)
 * without clearing unrelated queued actions.
 */
export const removePendingSidePanelAction = (
  target: SidePanelPendingAction,
): Promise<void> =>
  withPendingQueueLock(async () => {
    const queue = await readPendingQueue()
    let removed = false
    const remaining = queue.filter((item) => {
      if (removed) return true
      const sameEntry =
        (target.createdAt != null && item.createdAt === target.createdAt && item.url === target.url) ||
        (item.url === target.url &&
          item.capturedImage?.dataUrl === target.capturedImage?.dataUrl &&
          item.steps.length === target.steps.length &&
          item.selectedText === target.selectedText)
      if (sameEntry) {
        removed = true
        return false
      }
      return true
    })
    await writePendingQueue(remaining)
  })

/**
 * Dequeue the oldest pending side panel action matching `origin` (FIFO).
 */
const dequeuePendingActionForOrigin = (
  origin: string,
): Promise<SidePanelPendingAction | null> =>
  withPendingQueueLock(async () => {
    const queue = await readPendingQueue()
    const index = queue.findIndex((item) => {
      try {
        return new URL(item.url).origin === origin
      } catch {
        return false
      }
    })
    if (index < 0) return null
    const [matched] = queue.splice(index, 1)
    await writePendingQueue(queue)
    return matched
  })

/**
 * Read the next pending side panel action from session storage.
 * Returns the action if valid, otherwise null.
 */
const getPendingAction = async (): Promise<SidePanelPendingAction | null> => {
  const queue = await readPendingQueue()
  return queue[0] ?? null
}

/**
 * Check for a pending side panel action in session storage.
 * If a pending action exists for the port's origin, dequeues only that entry
 * (preserving any other concurrent pending actions) and runs it via the port.
 */
const runPendingSidePanelAction = async (
  port: chrome.runtime.Port,
): Promise<void> => {
  const origin = port.sender?.origin
  if (!origin) return
  const pending = await dequeuePendingActionForOrigin(origin)
  if (!pending) return
  if (pending.selectionFromClipboard || pending.clipboardForSteps) {
    try {
      const clipboard = await readClipboard()
      pending.clipboardText = clipboard.clipboardText
    } catch (e) {
      console.warn("Failed to read clipboard in background:", e)
    }
    if (pending.selectionFromClipboard) {
      pending.selectedText = pending.clipboardText
    }
  }
  runViaPort(port, pending)
}

/**
 * Handle a new side panel port connection.
 * If a tabId is queued for this origin, registers the port in sidePanelPorts and
 * attaches a disconnect listener. Always runs any pending page action steps.
 * Called from service_worker.ts onConnect when port.sender.tab.id is absent,
 * or when the tab is a registered side panel host tab (e.g. Vivaldi).
 */
export const handleSidePanelConnect = async (
  port: chrome.runtime.Port,
): Promise<void> => {
  const origin = port.sender?.origin
  if (!origin) return

  // Dequeue the tabId registered for this origin (FIFO for same-origin multi-tab).
  const queue = originToTabIdQueue.get(origin)
  if (queue?.length) {
    const tabId = queue.shift()!
    if (queue.length === 0) originToTabIdQueue.delete(origin)
    sidePanelPorts.set(tabId, port)
    port.onDisconnect.addListener(() => {
      if (sidePanelPorts.get(tabId) === port) {
        sidePanelPorts.delete(tabId)
      }
    })
  }

  await runPendingSidePanelAction(port)
}

/**
 * Handle the case where the side panel was already open when a page action was triggered.
 * Navigates the panel to the target URL to trigger a page reload and port reconnect,
 * after which handleSidePanelConnect will pick up the pending steps from storage and run them.
 * Called after openSidePanel resolves when no new onConnect event will fire.
 */
export const handleSidePanelOpened = async (): Promise<void> => {
  const tabId = lastOpenedTabId
  if (tabId == null) return

  const port = sidePanelPorts.get(tabId)
  if (!port) return

  const pending = await getPendingAction()
  if (!pending) return

  // Navigate to trigger a page reload and port reconnect.
  // The pending steps remain in storage and will be executed by
  // runPendingSidePanelAction when the panel reconnects.
  runViaPort(port, {
    url: pending.url,
    steps: [
      {
        id: generateRandomID(),
        delayMs: 0,
        skipRenderWait: false,
        param: {
          type: PAGE_ACTION_CONTROL.navigate,
          label: "",
          url: pending.url,
        },
      },
    ],
    selectedText: pending.selectedText,
    srcUrl: pending.srcUrl,
    clipboardText: pending.clipboardText,
    userVariables: pending.userVariables,
  })
}
