import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { PAGE_ACTION_EXEC_STATE as EXEC_STATE } from "@/const"
import type {
  MultiTabPageActionStatus,
  PageActionStatus,
  PageActionStep,
} from "@/types"
import type { PageAction } from "@/services/pageAction"
import { skipConditionWaitMs } from "./elementWait"
import {
  PAGE_ACTION_TIMEOUT as TIMEOUT,
  PAGE_ACTION_RENDER_WAIT_MAX,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONDITION_ACTION,
} from "@/const"

const CLICK_TYPES: string[] = [
  PAGE_ACTION_EVENT.click,
  PAGE_ACTION_EVENT.doubleClick,
  PAGE_ACTION_EVENT.tripleClick,
]

/**
 * Upper bound of how long a step may take to execute, including its delay.
 * A click first resolves its condition (a waitUntil condition polls up to its
 * own timeout, a skip condition see skipConditionWaitMs), then waits up to
 * waitClickableMs, and finally for the target element (up to TIMEOUT), so
 * these waits are added together.
 */
export const getStepTimeout = (step: PageActionStep): number => {
  const base = TIMEOUT + (step.delayMs ?? 0)
  if (!CLICK_TYPES.includes(step.param.type)) return base
  const { condition, waitClickableMs = 0 } = step.param as PageAction.Click
  let conditionWait = 0
  if (condition?.actionType === PAGE_ACTION_CONDITION_ACTION.waitUntil) {
    conditionWait = condition.timeout ?? TIMEOUT
  } else if (condition?.actionType === PAGE_ACTION_CONDITION_ACTION.skip) {
    conditionWait = skipConditionWaitMs(condition)
  }
  return base + conditionWait + waitClickableMs
}

const TYPING_TYPES: string[] = [
  PAGE_ACTION_EVENT.input,
  PAGE_ACTION_EVENT.filePaste,
]

/**
 * How long to wait for the page's reply to a step before giving up on it.
 * getStepTimeout() only covers the step's own waits (it also sizes the
 * progress shown to the user), but before them the page first waits for DOM
 * updates to settle, and typing or pasting the value itself takes time too
 * (one line at a time, or a file of up to ~1MB). Without this margin a step
 * that is still running is cut off, e.g. when the input appears late.
 */
export const getStepReplyTimeout = (step: PageActionStep): number => {
  const typing = TYPING_TYPES.includes(step.param.type) ? TIMEOUT : 0
  return getStepTimeout(step) + PAGE_ACTION_RENDER_WAIT_MAX + typing
}

/**
 * RunningStatus manages the execution status of page actions across multiple tabs.
 */
export const RunningStatus = {
  // Initialize status for a specific tab
  initTab: async (tabId: number, steps: PageActionStep[]) => {
    if (steps.length === 0) {
      throw new Error("Steps array cannot be empty")
    }

    const startStep = steps.find(
      (s) => s.param.type === PAGE_ACTION_CONTROL.start,
    )
    if ((startStep?.param as PageAction.Start)?.mode === "aiPrompt") {
      // Don't track AI Prompt actions in RunningStatus, as they are handled separately
      return
    }

    const multiStatus =
      (await Storage.get<MultiTabPageActionStatus>(
        SESSION_STORAGE_KEY.PA_RUNNING,
      )) ?? {}

    // Add new tab status with type safety
    const tabStatus: PageActionStatus = {
      tabId,
      stepId: steps[0].id,
      results: steps.map((s) => ({
        stepId: s.id,
        type: s.param.type,
        label: s.param.label,
        status: EXEC_STATE.Queue,
        duration: TIMEOUT,
      })),
    }

    multiStatus[tabId] = tabStatus
    await Storage.set(SESSION_STORAGE_KEY.PA_RUNNING, multiStatus)
  },

  // Update status for a specific tab
  updateTab: async (
    tabId: number,
    stepId: string,
    state: EXEC_STATE,
    message?: string,
    duration = TIMEOUT,
  ) => {
    return await Storage.update<MultiTabPageActionStatus>(
      SESSION_STORAGE_KEY.PA_RUNNING,
      (multiStatus) => {
        // Ensure multiStatus is properly typed
        const currentMultiStatus: MultiTabPageActionStatus = multiStatus ?? {}

        // Check if the tab exists before updating
        if (!currentMultiStatus[tabId]) {
          console.debug(`Tab ${tabId} not found in running status`)
          return currentMultiStatus
        }

        const currentTabStatus = currentMultiStatus[tabId]
        const updatedResults = currentTabStatus.results.map((r) =>
          r.stepId === stepId ? { ...r, status: state, message, duration } : r,
        )

        return {
          ...currentMultiStatus,
          [tabId]: {
            ...currentTabStatus,
            stepId,
            results: updatedResults,
          },
        }
      },
    )
  },

  // Get status for a specific tab
  getTab: async (tabId: number): Promise<PageActionStatus | null> => {
    try {
      const multiStatus = await Storage.get<MultiTabPageActionStatus>(
        SESSION_STORAGE_KEY.PA_RUNNING,
      )
      return multiStatus?.[tabId] ?? null
    } catch (error) {
      console.error("Failed to get tab status:", error)
      return null
    }
  },

  // Get all tab statuses
  getAll: async (): Promise<MultiTabPageActionStatus> => {
    try {
      return (
        (await Storage.get<MultiTabPageActionStatus>(
          SESSION_STORAGE_KEY.PA_RUNNING,
        )) ?? {}
      )
    } catch (error) {
      console.error("Failed to get all tab statuses:", error)
      return {}
    }
  },

  // Clear status for a specific tab
  clearTab: async (tabId: number) => {
    try {
      await Storage.update<MultiTabPageActionStatus>(
        SESSION_STORAGE_KEY.PA_RUNNING,
        (multiStatus) => {
          const currentMultiStatus: MultiTabPageActionStatus = multiStatus ?? {}
          const { [tabId]: removed, ...remaining } = currentMultiStatus
          return remaining
        },
      )
    } catch (error) {
      console.error("Failed to clear tab status:", error)
    }
  },

  // Clear all statuses
  clear: async () => {
    await Storage.set<MultiTabPageActionStatus>(
      SESSION_STORAGE_KEY.PA_RUNNING,
      {},
    )
  },

  // Subscribe to status changes
  subscribe: (cb: (status: MultiTabPageActionStatus) => void) => {
    Storage.addListener<MultiTabPageActionStatus>(
      SESSION_STORAGE_KEY.PA_RUNNING,
      cb,
    )
    return () => {
      Storage.removeListener(SESSION_STORAGE_KEY.PA_RUNNING, cb)
    }
  },
}
