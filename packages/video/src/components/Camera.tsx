import React from "react"
import { useVideoConfig } from "remotion"
import type { Point } from "../lib/timeline"

type CameraProps = {
  /** Point of the content (in content coordinates) shown at the frame center. */
  focus: Point
  /** 1 = content shown at its layout size. */
  zoom: number
  /**
   * Keep the content edges inside the frame so that the area outside the
   * content is never shown. Requires the content to be frame-sized.
   */
  clampToContent?: boolean
  children: React.ReactNode
}

/**
 * Virtual camera that zooms and pans over frame-sized content, like the
 * zoom-in / zoom-out of edited screen recordings.
 * Animate `focus` and `zoom` with `track()` / `trackPoint()`.
 */
export function Camera({
  focus,
  zoom,
  clampToContent = true,
  children,
}: CameraProps) {
  const { width, height } = useVideoConfig()

  let fx = focus.x
  let fy = focus.y
  if (clampToContent && zoom >= 1) {
    const halfW = width / 2 / zoom
    const halfH = height / 2 / zoom
    fx = Math.min(Math.max(fx, halfW), width - halfW)
    fy = Math.min(Math.max(fy, halfH), height - halfH)
  }

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        height,
        transformOrigin: "0 0",
        transform: `translate(${width / 2}px, ${height / 2}px) scale(${zoom}) translate(${-fx}px, ${-fy}px)`,
      }}
    >
      {children}
    </div>
  )
}
