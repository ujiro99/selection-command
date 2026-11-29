import { ALL_FORMATS, Input, UrlSource } from "mediabunny"
import { staticFile } from "remotion"
import type { Size } from "../../edit-spec/camera"

/** Display size of a recording in public/ (rotation applied). */
export async function getRecordingSize(src: string): Promise<Size> {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(staticFile(src)),
  })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error(`${src} has no video track`)
    return { width: track.displayWidth, height: track.displayHeight }
  } finally {
    input.dispose()
  }
}

/** Sizes of all the given recordings, keyed by `src`. */
export async function getRecordingSizes(
  srcs: string[],
): Promise<Record<string, Size>> {
  const unique = [...new Set(srcs)]
  const sizes = await Promise.all(unique.map(getRecordingSize))
  return Object.fromEntries(unique.map((src, i) => [src, sizes[i]]))
}
