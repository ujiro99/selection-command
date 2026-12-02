/*
 * Render every composition to <out>/<id>.mp4 with a poster image and write
 * <out>/manifest.json (see src/preview/manifest.ts).
 *
 * "Edit" is rendered once per specs/*.md and language (see
 * src/preview/specs.ts), listed first. A spec whose recordings are not in
 * public/recordings/ (`yarn recordings:download`) is skipped.
 *
 * Usage: vite-node scripts/render-previews.ts [--out out/preview]
 * Commit info comes from GITHUB_* variables on CI, or from git locally.
 */
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { bundle } from "@remotion/bundler"
import {
  getCompositions,
  renderMedia,
  renderStill,
  selectComposition,
} from "@remotion/renderer"
import { parseEditSpecMarkdown } from "../src/edit-spec/markdown"
import type { EditSpec } from "../src/edit-spec/schema"
import type {
  PreviewManifest,
  PreviewSubtitles,
  PreviewVideo,
  PreviewYouTube,
} from "../src/preview/manifest"
import {
  posterFrame,
  specPreviewId,
  specRecordings,
  specVideoLocales,
} from "../src/preview/specs"
import { formatSrt, formatVtt, youtubeFiles } from "../src/youtube/youtube"

/** Rendered per spec instead (see editTargets()). */
const EDIT_COMPOSITION = "Edit"
// Same as remotion.config.ts, which the renderer API doesn't read.
const LICENSE_KEY = "free-license"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

function git(...args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
  } catch {
    return ""
  }
}

type Target = {
  /** File name and id in the manifest. */
  id: string
  composition: Awaited<ReturnType<typeof selectComposition>>
  inputProps?: Record<string, unknown>
  /** `poster` of the EditSpec, if any. */
  poster?: number
  /** The EditSpec, for the subtitles and YouTube texts. */
  spec?: EditSpec
}

/**
 * Each specs/*.md in each language of `videoLocales` (or of its
 * translations), as props of "Edit".
 */
function editSpecs(): { id: string; spec: EditSpec }[] {
  const dir = path.join(root, "specs")
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .flatMap((file) => {
      const name = file.replace(/\.md$/, "")
      // A format error fails the run: these videos are the main output.
      const spec = parseEditSpecMarkdown(
        readFileSync(path.join(dir, file), "utf8"),
      )
      const missing = specRecordings(spec).filter(
        (src) => !existsSync(path.join(root, "public", src)),
      )
      if (missing.length > 0) {
        console.warn(`Skipping specs/${file}: missing ${missing.join(", ")}`)
        return []
      }
      return specVideoLocales(spec).map((locale) => ({
        id: specPreviewId(name, locale),
        spec: { ...spec, locale },
      }))
    })
}

/**
 * Subtitles of the video rendered from `spec` (in `spec.locale`), written as
 * <id>.<locale>.vtt / .srt, and the YouTube texts of the spec.
 */
function writeYouTubeFiles(
  outDir: string,
  id: string,
  spec: EditSpec,
): Pick<PreviewVideo, "subtitles" | "youtube"> {
  const subtitles: PreviewSubtitles[] = []
  const youtube: PreviewYouTube[] = []
  for (const { locale, metadata, cues } of youtubeFiles(spec, spec.locale)) {
    if (metadata) {
      const { title, description } = metadata
      youtube.push({ locale, title, description })
    }
    if (cues.length === 0) continue
    const vtt = `${id}.${locale}.vtt`
    const srt = `${id}.${locale}.srt`
    writeFileSync(path.join(outDir, vtt), formatVtt(cues))
    writeFileSync(path.join(outDir, srt), formatSrt(cues))
    subtitles.push({ locale, vtt, srt })
  }
  return {
    ...(subtitles.length ? { subtitles } : {}),
    ...(youtube.length ? { youtube } : {}),
  }
}

async function main() {
  const outDir = path.resolve(root, arg("out", "out/preview"))
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  console.log("Bundling...")
  const serveUrl = await bundle({
    entryPoint: path.join(root, "src/index.ts"),
    rootDir: root,
  })
  const targets: Target[] = []
  for (const { id, spec } of editSpecs()) {
    const inputProps = spec as unknown as Record<string, unknown>
    targets.push({
      id,
      inputProps,
      poster: spec.poster,
      spec,
      // Runs calculateMetadata with the spec: duration, size and fps.
      composition: await selectComposition({
        serveUrl,
        id: EDIT_COMPOSITION,
        inputProps,
      }),
    })
  }
  for (const composition of await getCompositions(serveUrl)) {
    if (composition.id === EDIT_COMPOSITION) continue
    targets.push({ id: composition.id, composition })
  }

  const videos: PreviewVideo[] = []
  for (const {
    id,
    composition,
    inputProps,
    poster: posterTime,
    spec,
  } of targets) {
    const file = `${id}.mp4`
    const poster = `${id}.jpg`
    console.log(`Rendering ${id}...`)
    const lengthInSeconds = composition.durationInFrames / composition.fps
    if (posterTime !== undefined && posterTime >= lengthInSeconds) {
      // posterFrame() clamps it to the last frame (the end card).
      console.warn(
        `${id}: poster ${posterTime}s is past the end of the video (${lengthInSeconds.toFixed(1)}s); using the last frame`,
      )
    }
    await renderMedia({
      composition,
      serveUrl,
      inputProps,
      codec: "h264",
      crf: 18,
      imageFormat: "jpeg",
      jpegQuality: 95,
      outputLocation: path.join(outDir, file),
      licenseKey: LICENSE_KEY,
    })
    await renderStill({
      composition,
      serveUrl,
      inputProps,
      frame: posterFrame(
        composition.durationInFrames,
        composition.fps,
        posterTime,
      ),
      imageFormat: "jpeg",
      jpegQuality: 85,
      output: path.join(outDir, poster),
      licenseKey: LICENSE_KEY,
    })
    videos.push({
      id,
      ...(spec ? writeYouTubeFiles(outDir, id, spec) : {}),
      file,
      poster,
      width: composition.width,
      height: composition.height,
      fps: composition.fps,
      durationInSeconds: composition.durationInFrames / composition.fps,
      sizeInBytes: statSync(path.join(outDir, file)).size,
    })
  }

  const env = process.env
  const runUrl =
    env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID
      ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
      : ""
  const commit = env.GITHUB_SHA || git("rev-parse", "HEAD")
  const manifest: PreviewManifest = {
    branch: env.GITHUB_REF_NAME || git("rev-parse", "--abbrev-ref", "HEAD"),
    commit,
    message: git("log", "-1", "--format=%s", commit),
    renderedAt: new Date().toISOString(),
    repository: env.GITHUB_REPOSITORY || "",
    runUrl,
    videos,
  }
  writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  )
  console.log(`Wrote ${videos.length} video(s) to ${outDir}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
