import {
  isRegionValid,
  normalizeDragRect,
  type ViewportMetrics,
  type ViewportRect,
} from "./geometry"

export const REGION_OVERLAY_ID = "__selection_command_region_overlay__"

export interface RegionSelectionResult {
  region: ViewportRect
  viewport: ViewportMetrics
}

let activeCancel: (() => void) | null = null

const waitTwoFrames = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve())
    })
  })

/**
 * Cancel and remove any active region selection overlay immediately.
 */
export const cancelActiveRegionSelection = (): void => {
  if (activeCancel) {
    activeCancel()
  }
}

export interface RegionSelectionOptions {
  /**
   * Optional frozen full-viewport snapshot data URL displayed under the
   * selection tint so moving/dynamic content cannot drift during drag.
   */
  frozenSnapshotUrl?: string
  /**
   * Invoked synchronously inside `pointerup` immediately after overlay
   * teardown (no await, no rAF delay) so callers can preserve the fresh
   * pointer-release user gesture for `chrome.sidePanel.open()`.
   */
  onValidPointerUp?: (result: RegionSelectionResult) => void
}

/**
 * Display a lightweight full-viewport drag overlay to select a screen region.
 *
 * Resolves with the selected CSS viewport rectangle and viewport metrics after
 * the overlay has been completely removed (and two animation frames when no
 * frozen snapshot is used). Resolves with `null` when cancelled via Escape,
 * right-click, pointercancel, or a drag smaller than `MIN_REGION_SIZE_PX`.
 */
export const startRegionSelection = (
  options?: RegionSelectionOptions,
): Promise<RegionSelectionResult | null> => {
  // Toggling an active overlay cancels the previous session cleanly.
  if (activeCancel) {
    activeCancel()
    return Promise.resolve(null)
  }

  return new Promise((resolve) => {
    const overlay = document.createElement("div")
    overlay.id = REGION_OVERLAY_ID
    overlay.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:2147483647",
      "cursor:crosshair",
      "background:rgba(0,0,0,0.28)",
      "user-select:none",
      "touch-action:none",
    ].join(";")

    if (options?.frozenSnapshotUrl) {
      const snapshotLayer = document.createElement("div")
      snapshotLayer.style.cssText = [
        "position:fixed",
        "inset:0",
        "pointer-events:none",
        `background-image:url("${options.frozenSnapshotUrl.replace(/"/g, "")}")`,
        "background-size:100% 100%",
        "background-repeat:no-repeat",
      ].join(";")
      const tintLayer = document.createElement("div")
      tintLayer.style.cssText = [
        "position:fixed",
        "inset:0",
        "pointer-events:none",
        "background:rgba(0,0,0,0.28)",
      ].join(";")
      overlay.style.background = "transparent"
      overlay.appendChild(snapshotLayer)
      overlay.appendChild(tintLayer)
    }

    const selectionBox = document.createElement("div")
    selectionBox.style.cssText = [
      "position:fixed",
      "border:2px solid #3b82f6",
      "background:rgba(59,130,246,0.14)",
      "display:none",
      "pointer-events:none",
      "box-sizing:border-box",
    ].join(";")
    overlay.appendChild(selectionBox)

    let settled = false
    let dragging = false
    let startX = 0
    let startY = 0

    const teardown = () => {
      window.removeEventListener("keydown", onKeyDown, true)
      overlay.removeEventListener("pointerdown", onPointerDown)
      overlay.removeEventListener("pointermove", onPointerMove)
      overlay.removeEventListener("pointerup", onPointerUp)
      overlay.removeEventListener("pointercancel", onCancel)
      overlay.removeEventListener("contextmenu", onCancel)
      overlay.remove()
      if (activeCancel === cancel) {
        activeCancel = null
      }
    }

    const cancel = () => {
      if (settled) return
      settled = true
      teardown()
      resolve(null)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      }
    }

    const onCancel = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) {
        cancel()
        return
      }
      dragging = true
      startX = event.clientX
      startY = event.clientY
      selectionBox.style.left = `${startX}px`
      selectionBox.style.top = `${startY}px`
      selectionBox.style.width = "0px"
      selectionBox.style.height = "0px"
      selectionBox.style.display = "block"
      if (typeof overlay.setPointerCapture === "function") {
        overlay.setPointerCapture(event.pointerId)
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return
      const rect = normalizeDragRect(
        startX,
        startY,
        event.clientX,
        event.clientY,
      )
      selectionBox.style.left = `${rect.x}px`
      selectionBox.style.top = `${rect.y}px`
      selectionBox.style.width = `${rect.width}px`
      selectionBox.style.height = `${rect.height}px`
    }

    const onPointerUp = (event: PointerEvent) => {
      if (!dragging || settled) return
      dragging = false
      const region = normalizeDragRect(
        startX,
        startY,
        event.clientX,
        event.clientY,
      )
      const viewport: ViewportMetrics = {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio || 1,
      }

      settled = true
      teardown()

      if (!isRegionValid(region)) {
        resolve(null)
        return
      }

      const result: RegionSelectionResult = { region, viewport }
      if (options?.onValidPointerUp) {
        options.onValidPointerUp(result)
        resolve(result)
        return
      }

      waitTwoFrames().then(() => resolve(result))
    }

    activeCancel = cancel
    window.addEventListener("keydown", onKeyDown, true)
    overlay.addEventListener("pointerdown", onPointerDown)
    overlay.addEventListener("pointermove", onPointerMove)
    overlay.addEventListener("pointerup", onPointerUp)
    overlay.addEventListener("pointercancel", onCancel)
    overlay.addEventListener("contextmenu", onCancel)
    document.documentElement.appendChild(overlay)
  })
}
