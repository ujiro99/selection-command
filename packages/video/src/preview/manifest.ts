/*
 * Metadata of one preview render, written next to the rendered files as
 * manifest.json and read by the gallery.
 */

export type PreviewVideo = {
  /** Composition id. */
  id: string
  /** File names relative to the manifest. */
  file: string
  poster: string
  width: number
  height: number
  fps: number
  durationInSeconds: number
  sizeInBytes: number
  /** Subtitles of the YouTube edition, one per language. */
  subtitles?: PreviewSubtitles[]
  /** YouTube title and description of the YouTube edition, one per language. */
  youtube?: PreviewYouTube[]
}

export type PreviewSubtitles = {
  locale: string
  /** WebVTT for <track>, and SubRip for uploading. */
  vtt: string
  srt: string
}

export type PreviewYouTube = {
  locale: string
  title: string
  description: string
}

export type PreviewManifest = {
  branch: string
  /** Full commit hash. */
  commit: string
  /** First line of the commit message. */
  message: string
  /** ISO 8601. */
  renderedAt: string
  /** "owner/name", used for links. Empty when unknown. */
  repository: string
  /** URL of the CI run that rendered it. Empty when rendered locally. */
  runUrl: string
  videos: PreviewVideo[]
}

/** Directory name for a branch: anything but [A-Za-z0-9._-] becomes "-". */
export function branchSlug(branch: string): string {
  return branch.replace(/[^A-Za-z0-9._-]/g, "-")
}
