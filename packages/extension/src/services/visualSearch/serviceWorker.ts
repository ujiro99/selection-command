import { OPEN_MODE, PAGE_ACTION_OPEN_MODE, POPUP_TYPE } from "@/const"
import {
  isVisualSearchCommand,
  pageActionUsesCapturedImage,
} from "@/lib/commandGuards"
import {
  enqueuePendingSidePanelAction,
  registerSidePanelTab,
  removePendingSidePanelAction,
} from "@/services/pageAction/serviceWorker-sidePanel"
import { withClearBeforeFirstInput } from "@/services/pageAction/helper"
import { resolvePopupSize } from "@/services/option/defaultSettings"
import {
  closeSidePanel,
  openPopupWindow,
  openTab,
} from "@/services/chrome"
import { Ipc, TabCommand } from "@/services/ipc"
import { SIDE_PANEL_RELAY_PATH } from "@/services/sidePanelUrl"
import {
  cancelPreOpenedSidePanel,
  consumePreOpenedSidePanel,
  preOpenSidePanel,
} from "@/services/sidePanelPreOpen"
import { isSidePanelSupported } from "@/services/sidePanelSupport"
import {
  captureAndCropRegion,
  captureViewportSnapshot,
  cropDataUrlToBlob,
  encodeBlobForSessionImage,
  VisualSearchCaptureError,
} from "./capture"
import {
  clearTabCaptures,
  consumeCapture,
  consumeSnapshot,
} from "./captureCache"
import type { ViewportMetrics, ViewportRect } from "./geometry"
import { GoogleLensError, GoogleLensProvider } from "./providers/googleLens"
import {
  YandexImagesError,
  YandexImagesProvider,
} from "./providers/yandexImages"
import {
  BingVisualSearchError,
  BingVisualSearchProvider,
} from "./providers/bingVisualSearch"
import type { VisualSearchProvider } from "./types"
import type { VisualSearchProviderId } from "./providerIds"
import type {
  PageActionCommand,
  ShowToastParam,
  VisualSearchCommand,
} from "@/types"
import type { SidePanelPendingAction } from "@/services/ipc"

type Sender = chrome.runtime.MessageSender

export type CaptureRegionParam = {
  region: ViewportRect
  viewport: ViewportMetrics
}

export type CaptureRegionResult =
  | { ok: true; captureId: string; width: number; height: number }
  | { ok: false; code: string; message: string }

export type ExecuteVisualSearchParam = {
  command: VisualSearchCommand
  captureId: string
  position?: { x: number; y: number } | null
}

const PROVIDERS: Record<VisualSearchProviderId, VisualSearchProvider> = {
  googleLens: GoogleLensProvider,
  yandexImages: YandexImagesProvider,
  bingVisualSearch: BingVisualSearchProvider,
}

const sendErrorToast = (tabId: number, title: string, description: string) => {
  Ipc.sendTab<ShowToastParam>(tabId, TabCommand.showToast, {
    title,
    description,
    action: "",
  }).catch(() => {})
}

export const handleCaptureRegion = (
  param: CaptureRegionParam,
  sender: Sender,
  response: (res: CaptureRegionResult) => void,
): boolean => {
  const tabId = sender.tab?.id
  const windowId = sender.tab?.windowId
  if (tabId == null || windowId == null) {
    response({
      ok: false,
      code: "NO_TAB",
      message: "Active tab is unavailable for region capture.",
    })
    return false
  }

  captureAndCropRegion({
    tabId,
    windowId,
    region: param.region,
    viewport: param.viewport,
  })
    .then((entry) => {
      response({
        ok: true,
        captureId: entry.captureId,
        width: entry.width,
        height: entry.height,
      })
    })
    .catch((err) => {
      const code =
        err instanceof VisualSearchCaptureError ? err.code : "CAPTURE_FAILED"
      const message = err instanceof Error ? err.message : String(err)
      console.error("[VisualSearch] captureRegion failed:", code, message)
      response({ ok: false, code, message })
    })
  return true
}

export const handlePreOpenVisualSearchSidePanel = (
  _param: unknown,
  sender: Sender,
  response: (res: boolean) => void,
): boolean => {
  const tabId = sender.tab?.id
  if (tabId == null) {
    response(false)
    return false
  }
  // Open synchronously before any await so the popup click's user gesture
  // survives to chrome.sidePanel.open().
  preOpenSidePanel(tabId)
  response(true)
  return false
}

export const handleDiscardVisualCapture = (
  param: { captureId?: string; cancelPreOpen?: boolean } | undefined,
  sender: Sender,
  response: (res: boolean) => void,
): boolean => {
  const tabId = sender.tab?.id
  if (tabId != null) {
    clearTabCaptures(tabId)
    if (param?.cancelPreOpen) {
      cancelPreOpenedSidePanel(tabId)
    }
  }
  response(true)
  return false
}

export const handleExecuteVisualSearch = (
  param: ExecuteVisualSearchParam,
  sender: Sender,
  response: (res: { ok: boolean; error?: string }) => void,
): boolean => {
  const tabId = sender.tab?.id
  if (tabId == null) {
    response({ ok: false, error: "No tab ID available." })
    return false
  }

  if (!isVisualSearchCommand(param.command)) {
    response({ ok: false, error: "Invalid visual search command." })
    return false
  }

  const { provider: providerId, openMode } = param.command.visualSearchOption
  const provider = PROVIDERS[providerId]
  if (!provider) {
    sendErrorToast(tabId, "Visual Search", `Unknown provider: ${providerId}`)
    response({ ok: false, error: `Unknown provider: ${providerId}` })
    return false
  }

  // Open the native side panel synchronously before any await so the popup
  // click's user gesture is preserved. The region was already captured before
  // the popup opened, so opening the side panel now causes no resize shift.
  const preOpened = consumePreOpenedSidePanel(tabId)
  const openedSidePanel =
    openMode === OPEN_MODE.SIDE_PANEL && isSidePanelSupported()
  if (openedSidePanel && !preOpened) {
    chrome.sidePanel
      .setOptions({ tabId, path: SIDE_PANEL_RELAY_PATH, enabled: true })
      .catch((e) => console.warn("[VisualSearch] setOptions failed:", e))
    chrome.sidePanel
      .open({ tabId })
      .catch((e) => console.error("[VisualSearch] sidePanel.open failed:", e))
  }

  const capture = consumeCapture(param.captureId, tabId)
  if (!capture) {
    if (openedSidePanel) {
      closeSidePanel(tabId).catch(() => {})
    }
    sendErrorToast(
      tabId,
      "Visual Search",
      "Captured region expired. Please select a region again.",
    )
    response({ ok: false, error: "Capture missing or expired." })
    return false
  }

  provider
    .searchByBlob(capture.blob)
    .then(async (resultUrl) => {
      if (openedSidePanel) {
        await chrome.sidePanel.setOptions({
          tabId,
          path: resultUrl,
          enabled: true,
        })
      } else if (openMode === OPEN_MODE.BACKGROUND_TAB) {
        await openTab({ url: resultUrl, active: false })
      } else if (
        openMode === OPEN_MODE.POPUP ||
        openMode === OPEN_MODE.WINDOW
      ) {
        await openPopupWindow({
          commandId: param.command.id,
          url: resultUrl,
          left: Math.round(param.position?.x ?? 100),
          top: Math.round(param.position?.y ?? 100),
          width: param.command.popupOption?.width,
          height: param.command.popupOption?.height,
          type:
            openMode === OPEN_MODE.WINDOW ? POPUP_TYPE.NORMAL : POPUP_TYPE.POPUP,
        })
      } else {
        await openTab({ url: resultUrl, active: true })
      }
      response({ ok: true })
    })
    .catch((err) => {
      if (openedSidePanel) {
        closeSidePanel(tabId).catch(() => {})
      }
      const message =
        err instanceof GoogleLensError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Visual search failed."
      sendErrorToast(tabId, "Visual Search", message)
      response({ ok: false, error: message })
    })

  return true
}

export type CaptureSnapshotResult =
  | { ok: true; snapshotId: string; dataUrl: string }
  | { ok: false; code: string; message: string }

export type ExecuteVisualSearchFromSnapshotParam = {
  command: VisualSearchCommand | PageActionCommand
  snapshotId: string
  region: ViewportRect
  viewport: ViewportMetrics
  position?: { x: number; y: number } | null
  selectedText?: string
  selectionFromClipboard?: boolean
  pageUrl?: string
  pageHtml?: string
  selectionHtml?: string
}

export const handleCaptureVisualSnapshot = (
  _param: unknown,
  sender: Sender,
  response: (res: CaptureSnapshotResult) => void,
): boolean => {
  const tabId = sender.tab?.id
  const windowId = sender.tab?.windowId
  if (tabId == null || windowId == null) {
    response({
      ok: false,
      code: "NO_TAB",
      message: "Active tab is unavailable for snapshot capture.",
    })
    return false
  }

  captureViewportSnapshot(tabId, windowId)
    .then((snapshot) => {
      response({
        ok: true,
        snapshotId: snapshot.snapshotId,
        dataUrl: snapshot.dataUrl,
      })
    })
    .catch((err) => {
      const code =
        err instanceof VisualSearchCaptureError ? err.code : "CAPTURE_FAILED"
      const message = err instanceof Error ? err.message : String(err)
      console.error("[VisualSearch] captureSnapshot failed:", code, message)
      response({ ok: false, code, message })
    })
  return true
}

export const handleExecuteVisualSearchFromSnapshot = (
  param: ExecuteVisualSearchFromSnapshotParam,
  sender: Sender,
  response: (res: { ok: boolean; error?: string }) => void,
): boolean => {
  const tabId = sender.tab?.id
  if (tabId == null) {
    response({ ok: false, error: "No tab ID available." })
    return false
  }

  if (pageActionUsesCapturedImage(param.command)) {
    const pageActionCmd = param.command
    const { openMode, startUrl, userVariables, clearFirstInput } =
      pageActionCmd.pageActionOption
    const steps =
      clearFirstInput === false
        ? pageActionCmd.pageActionOption.steps
        : withClearBeforeFirstInput(pageActionCmd.pageActionOption.steps)
    const openedSidePanel =
      openMode === PAGE_ACTION_OPEN_MODE.SIDE_PANEL && isSidePanelSupported()
    if (openedSidePanel) {
      // Clear any stale pre-open timer/generation from an earlier trigger so a
      // delayed timeout cannot close this freshly opened side panel.
      consumePreOpenedSidePanel(tabId)
      // Open synchronously before any await so pointerup preserves the gesture.
      chrome.sidePanel
        .setOptions({ tabId, path: SIDE_PANEL_RELAY_PATH, enabled: true })
        .catch((e) => console.warn("[VisualSearch] setOptions failed:", e))
      chrome.sidePanel
        .open({ tabId })
        .catch((e) => console.error("[VisualSearch] sidePanel.open failed:", e))
    }

    const snapshot = consumeSnapshot(param.snapshotId, tabId)
    if (!snapshot) {
      if (openedSidePanel) {
        closeSidePanel(tabId).catch(() => {})
      }
      sendErrorToast(
        tabId,
        pageActionCmd.title || "Page Action",
        "Captured snapshot expired. Please select a region again.",
      )
      response({ ok: false, error: "Snapshot missing or expired." })
      return false
    }

    cropDataUrlToBlob(snapshot.dataUrl, param.region, param.viewport)
      .then(({ blob }) => encodeBlobForSessionImage(blob))
      .then(async (capturedImage) => {
        if (openedSidePanel) {
          const pending: SidePanelPendingAction = {
            url: startUrl,
            steps,
            selectedText: param.selectedText ?? "",
            srcUrl: param.pageUrl || sender.tab?.url || "",
            clipboardText: "",
            selectionFromClipboard: param.selectionFromClipboard,
            pageHtml: param.pageHtml,
            selectionHtml: param.selectionHtml,
            userVariables: userVariables ?? [],
            capturedImage,
          }
          await enqueuePendingSidePanelAction(pending)
          registerSidePanelTab(tabId, startUrl)
          try {
            await chrome.sidePanel.setOptions({
              tabId,
              path: startUrl,
              enabled: true,
            })
          } catch (navErr) {
            await removePendingSidePanelAction(pending)
            throw navErr
          }
          response({ ok: true })
          return
        }

        const size = resolvePopupSize(pageActionCmd.popupOption)
        const { openAndRun } = await import(
          "@/services/pageAction/serviceWorker"
        )
        const targetUrl = param.selectionFromClipboard
          ? {
              searchUrl: startUrl,
              selectionText: param.selectedText ?? "",
              selectionFromClipboard: true,
              pageUrl: param.pageUrl || sender.tab?.url || "",
            }
          : startUrl
        openAndRun(
          {
            commandId: pageActionCmd.id,
            url: targetUrl,
            pageUrl: pageActionCmd.pageActionOption.pageUrl,
            steps,
            left: Math.round(param.position?.x ?? 100),
            top: Math.round(param.position?.y ?? 100),
            ...size,
            selectedText: param.selectedText ?? "",
            srcUrl: param.pageUrl || sender.tab?.url || "",
            openMode,
            pageHtml: param.pageHtml,
            selectionHtml: param.selectionHtml,
            userVariables: userVariables ?? [],
            capturedImage,
          },
          sender,
          (res) => response({ ok: res !== false }),
        )
      })
      .catch((err) => {
        if (openedSidePanel) {
          closeSidePanel(tabId).catch(() => {})
        }
        const message =
          err instanceof VisualSearchCaptureError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to run captured-image page action."
        sendErrorToast(tabId, pageActionCmd.title || "Page Action", message)
        response({ ok: false, error: message })
      })
    return true
  }

  if (!isVisualSearchCommand(param.command)) {
    response({ ok: false, error: "Invalid visual search command." })
    return false
  }

  const { provider: providerId, openMode } = param.command.visualSearchOption
  const provider = PROVIDERS[providerId]
  if (!provider) {
    sendErrorToast(tabId, "Visual Search", `Unknown provider: ${providerId}`)
    response({ ok: false, error: `Unknown provider: ${providerId}` })
    return false
  }

  // Open the native side panel synchronously before any await so the fresh
  // pointer-release (pointerup) gesture opens it directly without a premature
  // blank panel during region selection. Because the snapshot was captured at
  // full width before selection, side-panel resizing cannot shift crop coords.
  const openedSidePanel =
    openMode === OPEN_MODE.SIDE_PANEL && isSidePanelSupported()
  if (openedSidePanel) {
    // Clear any stale pre-open timer/generation from an earlier trigger so a
    // delayed timeout cannot close this freshly opened side panel.
    consumePreOpenedSidePanel(tabId)
    chrome.sidePanel
      .setOptions({ tabId, path: SIDE_PANEL_RELAY_PATH, enabled: true })
      .catch((e) => console.warn("[VisualSearch] setOptions failed:", e))
    chrome.sidePanel
      .open({ tabId })
      .catch((e) => console.error("[VisualSearch] sidePanel.open failed:", e))
  }

  const snapshot = consumeSnapshot(param.snapshotId, tabId)
  if (!snapshot) {
    if (openedSidePanel) {
      closeSidePanel(tabId).catch(() => {})
    }
    sendErrorToast(
      tabId,
      "Visual Search",
      "Captured snapshot expired. Please select a region again.",
    )
    response({ ok: false, error: "Snapshot missing or expired." })
    return false
  }

  cropDataUrlToBlob(snapshot.dataUrl, param.region, param.viewport)
    .then(({ blob }) => provider.searchByBlob(blob))
    .then(async (resultUrl) => {
      if (openedSidePanel) {
        await chrome.sidePanel.setOptions({
          tabId,
          path: resultUrl,
          enabled: true,
        })
      } else if (openMode === OPEN_MODE.BACKGROUND_TAB) {
        await openTab({ url: resultUrl, active: false })
      } else if (
        openMode === OPEN_MODE.POPUP ||
        openMode === OPEN_MODE.WINDOW
      ) {
        await openPopupWindow({
          commandId: param.command.id,
          url: resultUrl,
          left: Math.round(param.position?.x ?? 100),
          top: Math.round(param.position?.y ?? 100),
          width: param.command.popupOption?.width,
          height: param.command.popupOption?.height,
          type:
            openMode === OPEN_MODE.WINDOW ? POPUP_TYPE.NORMAL : POPUP_TYPE.POPUP,
        })
      } else {
        await openTab({ url: resultUrl, active: true })
      }
      response({ ok: true })
    })
    .catch((err) => {
      if (openedSidePanel) {
        closeSidePanel(tabId).catch(() => {})
      }
      const message =
        err instanceof GoogleLensError ||
        err instanceof YandexImagesError ||
        err instanceof BingVisualSearchError ||
        err instanceof VisualSearchCaptureError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Visual search failed."
      sendErrorToast(tabId, "Visual Search", message)
      response({ ok: false, error: message })
    })

  return true
}

/**
 * Trigger snapshot-first region selection overlay in the specified tab.
 * Captures the full-width viewport FIRST (while activeTab is granted for
 * context-menu and shortcut invocations, and before any side panel opens),
 * then displays the frozen snapshot inside the drag overlay.
 */
export type RegionInvocationContext = {
  selectionText?: string
  selectionFromClipboard?: boolean
  pageUrl?: string
}

export const startVisualSearchInTab = async (
  tabId: number,
  command?: VisualSearchCommand | PageActionCommand,
  invocation?: RegionInvocationContext,
): Promise<void> => {
  try {
    const tab = await chrome.tabs.get(tabId)
    const snapshot = await captureViewportSnapshot(tabId, tab.windowId)
    await Ipc.sendTab(tabId, TabCommand.startRegionSelection, {
      command,
      snapshotId: snapshot.snapshotId,
      dataUrl: snapshot.dataUrl,
      selectionText: invocation?.selectionText,
      selectionFromClipboard: invocation?.selectionFromClipboard,
      pageUrl: invocation?.pageUrl,
    })
  } catch (error) {
    cancelPreOpenedSidePanel(tabId)
    const message =
      error instanceof VisualSearchCaptureError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Failed to start visual search."
    sendErrorToast(tabId, "Visual Search", message)
    throw error
  }
}
