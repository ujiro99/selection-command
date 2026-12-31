import {
  storeCapture,
  storeSnapshot,
  type CachedCapture,
  type CachedSnapshot,
} from "./captureCache"
import {
  computeCropRect,
  isRegionValid,
  type ViewportMetrics,
  type ViewportRect,
} from "./geometry"
import { isCapturePermissionError } from "./permissions"

/**
 * Minimum spacing between captureVisibleTab calls to stay within Chromium's
 * MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (2 calls/sec) quota.
 */
export const MIN_CAPTURE_INTERVAL_MS = 550

/**
 * Maximum data URL byte budget for passing a cropped region into a Page Action
 * execution session (safely below Chrome's 10 MB `chrome.storage.session` limit).
 */
export const MAX_SESSION_IMAGE_BYTES = 6 * 1024 * 1024

export type VisualSearchCaptureErrorCode =
  | "INVALID_REGION"
  | "CAPTURE_IN_PROGRESS"
  | "TAB_CHANGED"
  | "PERMISSION_REQUIRED"
  | "IMAGE_TOO_LARGE"
  | "CAPTURE_FAILED"

export class VisualSearchCaptureError extends Error {
  readonly code: VisualSearchCaptureErrorCode

  constructor(code: VisualSearchCaptureErrorCode, message: string) {
    super(message)
    this.name = "VisualSearchCaptureError"
    this.code = code
  }
}

export interface CaptureRegionRequest {
  tabId: number
  windowId: number
  region: ViewportRect
  viewport: ViewportMetrics
}

let captureInFlight = false
let lastCaptureTimestamp = 0

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

const getActiveTabId = async (windowId: number): Promise<number | undefined> => {
  const [activeTab] = await chrome.tabs.query({ active: true, windowId })
  return activeTab?.id
}

export const cropDataUrlToBlob = async (
  dataUrl: string,
  region: ViewportRect,
  viewport: ViewportMetrics,
): Promise<{ blob: Blob; width: number; height: number }> => {
  const response = await fetch(dataUrl)
  const fullBlob = await response.blob()
  const bitmap = await createImageBitmap(fullBlob)

  try {
    const crop = computeCropRect(region, viewport, bitmap.width, bitmap.height)
    if (!crop) {
      throw new VisualSearchCaptureError(
        "INVALID_REGION",
        "Selected region falls outside the captured viewport.",
      )
    }

    const canvas = new OffscreenCanvas(crop.sw, crop.sh)
    const ctx = canvas.getContext("2d")
    if (!ctx) {
      throw new VisualSearchCaptureError(
        "CAPTURE_FAILED",
        "Failed to acquire 2D context for cropping.",
      )
    }

    ctx.drawImage(
      bitmap,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      crop.sw,
      crop.sh,
    )
    const blob = await canvas.convertToBlob({ type: "image/png" })
    return { blob, width: crop.sw, height: crop.sh }
  } finally {
    bitmap.close()
  }
}

/**
 * Capture the visible viewport for `tabId`, crop the requested region, and
 * store the resulting PNG blob in the tab-specific capture cache.
 */
export const captureAndCropRegion = async (
  request: CaptureRegionRequest,
): Promise<CachedCapture> => {
  const { tabId, windowId, region, viewport } = request

  if (!isRegionValid(region)) {
    throw new VisualSearchCaptureError(
      "INVALID_REGION",
      "Selected region is too small.",
    )
  }

  if (captureInFlight) {
    throw new VisualSearchCaptureError(
      "CAPTURE_IN_PROGRESS",
      "A region capture is already in progress.",
    )
  }

  captureInFlight = true
  try {
    const activeBefore = await getActiveTabId(windowId)
    if (activeBefore !== tabId) {
      throw new VisualSearchCaptureError(
        "TAB_CHANGED",
        "Active tab changed before screenshot capture started.",
      )
    }

    const waitMs = Math.max(
      0,
      MIN_CAPTURE_INTERVAL_MS - (Date.now() - lastCaptureTimestamp),
    )
    if (waitMs > 0) {
      await sleep(waitMs)
    }

    const activeAfterWait = await getActiveTabId(windowId)
    if (activeAfterWait !== tabId) {
      throw new VisualSearchCaptureError(
        "TAB_CHANGED",
        "Active tab changed before screenshot capture executed.",
      )
    }

    lastCaptureTimestamp = Date.now()
    let dataUrl: string
    try {
      // JPEG q=92 is ~11x faster to encode and ~4x smaller over IPC than PNG
      // for full-viewport snapshots while preserving crisp visual-search detail.
      // Do not pre-block when optional <all_urls> is absent: valid per-tab
      // activeTab grants (context menu / keyboard shortcut) still succeed.
      dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
        format: "jpeg",
        quality: 92,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (isCapturePermissionError(message)) {
        throw new VisualSearchCaptureError(
          "PERMISSION_REQUIRED",
          "Screenshot permission required for in-page popup launch. Enable it in Options (Visual Search) or use a context menu / keyboard shortcut.",
        )
      }
      throw new VisualSearchCaptureError("CAPTURE_FAILED", message)
    }

    const activeAfterCapture = await getActiveTabId(windowId)
    if (activeAfterCapture !== tabId) {
      throw new VisualSearchCaptureError(
        "TAB_CHANGED",
        "Active tab changed during screenshot capture.",
      )
    }

    const { blob, width, height } = await cropDataUrlToBlob(
      dataUrl,
      region,
      viewport,
    )

    return storeCapture({ tabId, blob, width, height, region })
  } finally {
    captureInFlight = false
  }
}

/**
 * Capture a full-viewport PNG snapshot for `tabId` BEFORE showing the region
 * selection overlay or opening the side panel. Keeps the page full-width and
 * freezes moving content cleanly during drag selection.
 */
export const captureViewportSnapshot = async (
  tabId: number,
  windowId: number,
): Promise<CachedSnapshot> => {
  if (captureInFlight) {
    throw new VisualSearchCaptureError(
      "CAPTURE_IN_PROGRESS",
      "A region capture is already in progress.",
    )
  }

  captureInFlight = true
  try {
    const activeBefore = await getActiveTabId(windowId)
    if (activeBefore !== tabId) {
      throw new VisualSearchCaptureError(
        "TAB_CHANGED",
        "Active tab changed before screenshot capture started.",
      )
    }

    const waitMs = Math.max(
      0,
      MIN_CAPTURE_INTERVAL_MS - (Date.now() - lastCaptureTimestamp),
    )
    if (waitMs > 0) {
      await sleep(waitMs)
    }

    const activeAfterWait = await getActiveTabId(windowId)
    if (activeAfterWait !== tabId) {
      throw new VisualSearchCaptureError(
        "TAB_CHANGED",
        "Active tab changed before screenshot capture executed.",
      )
    }

    lastCaptureTimestamp = Date.now()
    let dataUrl: string
    try {
      // JPEG q=92 is ~11x faster to encode and ~4x smaller over IPC than PNG
      // for full-viewport snapshots while preserving crisp visual-search detail.
      // Do not pre-block when optional <all_urls> is absent: valid per-tab
      // activeTab grants (context menu / keyboard shortcut) still succeed.
      dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
        format: "jpeg",
        quality: 92,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (isCapturePermissionError(message)) {
        throw new VisualSearchCaptureError(
          "PERMISSION_REQUIRED",
          "Screenshot permission required for in-page popup launch. Enable it in Options (Visual Search) or use a context menu / keyboard shortcut.",
        )
      }
      throw new VisualSearchCaptureError("CAPTURE_FAILED", message)
    }

    const activeAfterCapture = await getActiveTabId(windowId)
    if (activeAfterCapture !== tabId) {
      throw new VisualSearchCaptureError(
        "TAB_CHANGED",
        "Active tab changed during screenshot capture.",
      )
    }

    return storeSnapshot({ tabId, dataUrl })
  } finally {
    captureInFlight = false
  }
}

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () =>
      reject(reader.error ?? new Error("Failed to encode captured image."))
    reader.readAsDataURL(blob)
  })

/**
 * Encode a cropped image blob for a Page Action runtime image session.
 * Keeps lossless PNG when within `MAX_SESSION_IMAGE_BYTES`; otherwise falls
 * back to high-quality JPEG (0.92). Throws `IMAGE_TOO_LARGE` rather than
 * silently discarding image data if even the compressed image exceeds budget.
 */
export const encodeBlobForSessionImage = async (
  blob: Blob,
): Promise<{ dataUrl: string; fileName: string; fileType: string }> => {
  const pngUrl = await blobToDataUrl(blob)
  if (pngUrl.length <= MAX_SESSION_IMAGE_BYTES) {
    return {
      dataUrl: pngUrl,
      fileName: "captured-region.png",
      fileType: blob.type || "image/png",
    }
  }

  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) {
      throw new VisualSearchCaptureError(
        "IMAGE_TOO_LARGE",
        "Captured region exceeds the 6 MB session size limit. Please select a smaller region.",
      )
    }
    ctx.drawImage(bitmap, 0, 0)
    const jpegBlob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: 0.92,
    })
    const jpegUrl = await blobToDataUrl(jpegBlob)
    if (jpegUrl.length <= MAX_SESSION_IMAGE_BYTES) {
      return {
        dataUrl: jpegUrl,
        fileName: "captured-region.jpg",
        fileType: "image/jpeg",
      }
    }
  } finally {
    bitmap.close()
  }

  throw new VisualSearchCaptureError(
    "IMAGE_TOO_LARGE",
    "Captured region exceeds the 6 MB session size limit. Please select a smaller region.",
  )
}

/** Test-only reset helper for module state. */
export const __test = {
  reset: () => {
    captureInFlight = false
    lastCaptureTimestamp = 0
  },
}
