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

/**
 * Sizes of the given recordings, keyed by `src`. A recording that can't be
 * read is left out with a warning, so that listing the compositions (e.g.
 * scripts/render-previews.ts in CI, where public/recordings/ is empty)
 * doesn't fail. Rendering it still fails when the video is loaded.
 */
export async function getRecordingSizes(
  srcs: string[],
): Promise<Record<string, Size>> {
  const unique = [...new Set(srcs)]
  const sizes = await Promise.all(
    unique.map((src) =>
      getRecordingSize(src).catch((e: unknown) => {
        console.warn(
          `[Edit] can't read the size of ${src}: ${(e as Error).message}`,
        )
        return null
      }),
    ),
  )
  return Object.fromEntries(
    unique.flatMap((src, i) => {
      const size = sizes[i]
      return size ? [[src, size]] : []
    }),
  )
}
