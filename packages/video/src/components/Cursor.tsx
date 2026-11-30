import { interpolate } from "remotion"
import type { Point } from "../lib/timeline"
import { easeOut } from "../lib/timeline"

export type CursorKind = "arrow" | "text"

type CursorProps = {
  position: Point
  kind?: CursorKind
  /** Current frame, used for the click animations. */
  frame: number
  /** Frames at which the mouse button is pressed. */
  clicks?: number[]
  /** Size multiplier. The cursor is drawn at ~24px when 1. */
  scale?: number
  opacity?: number
}

const PRESS_FRAMES = 6
const RING_FRAMES = 14

/**
 * Mouse pointer with a press animation and a ring that expands on click,
 * similar to screen recordings with click highlighting.
 * `position` is the hot spot (the arrow tip, or the I-beam center).
 */
export function Cursor({
  position,
  kind = "arrow",
  frame,
  clicks = [],
  scale = 1,
  opacity = 1,
}: CursorProps) {
  // The most recent click that has started.
  const started = clicks.filter((c) => c <= frame)
  const lastClick = started.length > 0 ? Math.max(...started) : undefined
  const sinceClick = lastClick == null ? Infinity : frame - lastClick

  const press =
    sinceClick < PRESS_FRAMES
      ? interpolate(
          sinceClick,
          [0, PRESS_FRAMES / 2, PRESS_FRAMES],
          [1, 0.82, 1],
        )
      : 1

  const ringProgress =
    sinceClick < RING_FRAMES ? easeOut(sinceClick / RING_FRAMES) : null

  return (
    <div
      style={{
        position: "absolute",
        left: position.x,
        top: position.y,
        width: 0,
        height: 0,
        opacity,
        pointerEvents: "none",
        zIndex: 1000,
      }}
    >
      {ringProgress != null && (
        <div
          style={{
            position: "absolute",
            left: -22 * scale,
            top: -22 * scale,
            width: 44 * scale,
            height: 44 * scale,
            borderRadius: "50%",
            border: `${2.5 * scale}px solid rgba(30, 41, 59, 0.55)`,
            background: "rgba(148, 163, 184, 0.18)",
            transform: `scale(${0.4 + ringProgress * 0.8})`,
            opacity: 1 - ringProgress,
          }}
        />
      )}
      <div
        style={{
          transform: `scale(${scale * press})`,
          transformOrigin: kind === "arrow" ? "0 0" : "50% 50%",
        }}
      >
        {kind === "arrow" ? <ArrowSvg /> : <IBeamSvg />}
      </div>
    </div>
  )
}

function ArrowSvg() {
  // macOS-like arrow. The tip is at (0, 0).
  return (
    <svg
      width={26}
      height={34}
      viewBox="0 0 26 34"
      style={{
        position: "absolute",
        left: -2,
        top: -1,
        overflow: "visible",
        filter: "drop-shadow(0 2px 2px rgba(0,0,0,0.28))",
      }}
    >
      <path
        d="M2 1 L2 26 L8 20.5 L12.2 30.5 L16.4 28.7 L12.3 19 L20.5 19 Z"
        fill="#111"
        stroke="#fff"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </svg>
  )
}

function IBeamSvg() {
  // Text cursor centered on (0, 0).
  return (
    <svg
      width={14}
      height={28}
      viewBox="0 0 14 28"
      style={{
        position: "absolute",
        left: -7,
        top: -14,
        overflow: "visible",
        filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.25))",
      }}
    >
      <path
        d="M2 2 C5 2 7 3 7 5 L7 23 C7 25 5 26 2 26 M12 2 C9 2 7 3 7 5 M7 23 C7 25 9 26 12 26 M4 14 L10 14"
        fill="none"
        stroke="#fff"
        strokeWidth={4}
        strokeLinecap="round"
      />
      <path
        d="M2 2 C5 2 7 3 7 5 L7 23 C7 25 5 26 2 26 M12 2 C9 2 7 3 7 5 M7 23 C7 25 9 26 12 26 M4 14 L10 14"
        fill="none"
        stroke="#111"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </svg>
  )
}
