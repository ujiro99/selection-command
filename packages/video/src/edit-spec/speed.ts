import type { SpeedSegment } from "./schema"

/*
 * Maps the recording's time to the output's time for a clip with
 * fast-forwarded parts (EditSpec `clip.speed`).
 */

/** A part of the clip played at one rate. Frames are at the output fps. */
export type SpeedPiece = {
  /** First frame of the recording (the `trimBefore` of the video). */
  srcStart: number
  /** Playback rate, 1 = normal. */
  rate: number
  /** Start in the clip's output, frames from the clip's start. */
  outStart: number
  /** Length in the output. */
  outFrames: number
}

type Span = { from: number; to: number; rate: number }

/**
 * Split `in`..`out` (seconds in the recording) into pieces of constant rate.
 * Throws when a segment is outside the clip or overlaps another.
 */
export function speedPieces(
  inSec: number,
  outSec: number,
  segments: SpeedSegment[],
  fps: number,
): SpeedPiece[] {
  const sorted = [...segments].sort((a, b) => a.from - b.from)
  const spans: Span[] = []
  let cursor = inSec
  for (const s of sorted) {
    if (s.from < inSec || s.to > outSec) {
      throw new Error(
        `speed ${s.from}–${s.to} is outside the clip (${inSec}–${outSec})`,
      )
    }
    if (s.from < cursor) {
      throw new Error(`speed ${s.from}–${s.to} overlaps another segment`)
    }
    if (s.from > cursor) spans.push({ from: cursor, to: s.from, rate: 1 })
    spans.push({ from: s.from, to: s.to, rate: s.rate })
    cursor = s.to
  }
  if (cursor < outSec) spans.push({ from: cursor, to: outSec, rate: 1 })

  // Round the cumulative output time, so rounding errors don't add up.
  const pieces: SpeedPiece[] = []
  let outSeconds = 0
  for (const span of spans) {
    const outStart = Math.round(outSeconds * fps)
    outSeconds += (span.to - span.from) / span.rate
    const outFrames = Math.round(outSeconds * fps) - outStart
    if (outFrames <= 0) continue
    pieces.push({
      srcStart: Math.round(span.from * fps),
      rate: span.rate,
      outStart,
      outFrames,
    })
  }
  return pieces
}

/** Total output frames of the pieces. */
export function piecesFrames(pieces: SpeedPiece[]): number {
  const last = pieces.at(-1)
  return last ? last.outStart + last.outFrames : 0
}

/**
 * Output frame (from the clip's start) at which the recording reaches
 * `seconds`. Clamped to the clip.
 */
export function outputFrameAt(
  pieces: SpeedPiece[],
  seconds: number,
  fps: number,
): number {
  const srcFrame = seconds * fps
  for (const p of pieces) {
    const srcEnd = p.srcStart + p.outFrames * p.rate
    if (srcFrame < srcEnd) {
      const offset = Math.max(0, srcFrame - p.srcStart) / p.rate
      return Math.round(p.outStart + offset)
    }
  }
  return piecesFrames(pieces)
}
