/*
 * Renders everything made from EditSpec files (docs/edit-spec.md, 2.2):
 *
 *   <out>/<name>.mp4, <name>-ja.mp4, ...   with captions, one per language
 *   <out>/<name>-youtube.mp4               the YouTube edition: English,
 *                                          no captions (if ## YouTube)
 *   <out>/<name>-youtube.<locale>.srt      its subtitles (and .vtt)
 *   <out>/<name>-youtube.<locale>.title.txt / .description.txt
 *   <out>/<id>.jpg, manifest.json          posters and the list for the
 *                                          preview gallery
 *
 * Without spec files, every specs/*.md and the other compositions are
 * rendered (the CI preview). A spec whose recordings are not in
 * public/recordings/ (`yarn recordings:download`) gets its texts only.
 *
 * Usage: vite-node scripts/export.ts [specs/<name>.md...] [--out out/export]
 *          [--texts-only]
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
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
} from "../src/edit-spec/markdown"
import type { EditSpec } from "../src/edit-spec/schema"
import type {
  PreviewManifest,
  PreviewSubtitles,
  PreviewVideo,
  PreviewYouTube,
} from "../src/preview/manifest"
import {
  posterFrame,
  specRecordings,
  specVideos,
  type SpecVideo,
} from "../src/preview/specs"
import { formatSrt, formatVtt, youtubeFiles } from "../src/youtube/youtube"
import { createWebpackOverride } from "../webpack-override"

/** Rendered per spec instead (see specVideos()). */
const EDIT_COMPOSITION = "Edit"
// Same as remotion.config.ts, which the renderer API doesn't read.
const LICENSE_KEY = "free-license"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

/** `--name value` or `--name=value`. */
function arg(name: string): string | undefined {
  const argv = process.argv
  const i = argv.indexOf(`--${name}`)
  if (i >= 0) return argv[i + 1]
  return argv
    .find((a) => a.startsWith(`--${name}=`))
    ?.slice(`--${name}=`.length)
}

function git(...args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
  } catch {
    return ""
  }
}

type SpecFile = { file: string; name: string; spec: EditSpec }

/** Parse the spec files; exits with the errors (with line numbers). */
function readSpecs(files: string[]): SpecFile[] {
  let failed = false
  const specs = files.flatMap((file) => {
    try {
      const spec = parseEditSpecMarkdown(readFileSync(file, "utf8"))
      return [{ file, name: path.basename(file, ".md"), spec }]
    } catch (e) {
      failed = true
      if (e instanceof EditSpecMarkdownError) {
        for (const err of e.errors) {
          console.error(`${file}:${err.line}: ${err.message}`)
        }
      } else {
        console.error(`${file}: ${(e as Error).message}`)
      }
      return []
    }
  })
  if (failed) process.exit(1)
  return specs
}

/**
 * Subtitles, title and description of a YouTube edition, written next to
 * its video as <id>.<locale>.*. Warnings that repeat in every language
 * are shown once.
 */
function writeYouTubeFiles(
  outDir: string,
  id: string,
  spec: EditSpec,
): Pick<PreviewVideo, "subtitles" | "youtube"> {
  const subtitles: PreviewSubtitles[] = []
  const youtube: PreviewYouTube[] = []
  const shown = new Set<string>()
  for (const { locale, metadata, cues, warnings } of youtubeFiles(spec)) {
    const base = `${id}.${locale}`
    if (metadata) {
      const { title, description } = metadata
      writeFileSync(path.join(outDir, `${base}.title.txt`), title + "\n")
      writeFileSync(
        path.join(outDir, `${base}.description.txt`),
        description + "\n",
      )
      youtube.push({ locale, title, description })
    }
    if (cues.length > 0) {
      const vtt = `${base}.vtt`
      const srt = `${base}.srt`
      writeFileSync(path.join(outDir, vtt), formatVtt(cues))
      writeFileSync(path.join(outDir, srt), formatSrt(cues))
      subtitles.push({ locale, vtt, srt })
    }
    for (const w of warnings.filter((w) => !shown.has(w))) {
      shown.add(w)
      console.warn(`${id} [${locale}] ${w}`)
    }
  }
  console.log(
    `Wrote the YouTube texts of ${id} (${youtube.length || subtitles.length} languages)`,
  )
  return {
    ...(subtitles.length ? { subtitles } : {}),
    ...(youtube.length ? { youtube } : {}),
  }
}

type Target = {
  /** File name and id in the manifest. */
  id: string
  composition: Awaited<ReturnType<typeof selectComposition>>
  inputProps?: Record<string, unknown>
  /** `poster` of the EditSpec, if any. */
  poster?: number
  /** Subtitles and YouTube texts, already written. */
  extra?: Pick<PreviewVideo, "subtitles" | "youtube">
}

async function main() {
  const files = process.argv.slice(2).filter((a) => a.endsWith(".md"))
  const all = files.length === 0
  const textsOnly = process.argv.includes("--texts-only")
  // An empty value (`--out=`) falls back to the default too.
  const outDir = path.resolve(root, arg("out") || "out/export")
  // outDir is emptied below: never this package or a directory above it.
  if (!path.relative(outDir, root).startsWith("..")) {
    console.error(`--out must not contain packages/video: ${outDir}`)
    process.exit(1)
  }

  const specFiles = all
    ? readdirSync(path.join(root, "specs"))
        .filter((f) => f.endsWith(".md"))
        .sort()
        .map((f) => path.join(root, "specs", f))
    : files
  const specs = readSpecs(specFiles)

  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  // Texts first: they need no recordings and no rendering.
  const videos: (SpecVideo & { extra?: Target["extra"]; name: string })[] = []
  const renderable = new Set<string>()
  for (const { name, spec, file } of specs) {
    const missing = specRecordings(spec).filter(
      (src) => !existsSync(path.join(root, "public", src)),
    )
    if (missing.length === 0) renderable.add(name)
    else if (!textsOnly) {
      console.warn(
        `Skipping the videos of ${file}: missing ${missing.join(", ")}`,
      )
    }
    for (const video of specVideos(name, spec)) {
      let extra: Target["extra"]
      try {
        extra = video.youtube
          ? writeYouTubeFiles(outDir, video.id, spec)
          : undefined
      } catch (e) {
        // e.g. a description longer than YouTube accepts: name the spec.
        console.error(`${file}: ${(e as Error).message}`)
        process.exit(1)
      }
      videos.push({ ...video, name, extra })
    }
  }
  if (textsOnly) {
    console.log(`Wrote the texts to ${outDir}`)
    return
  }

  console.log("Bundling...")
  const serveUrl = await bundle({
    entryPoint: path.join(root, "src/index.ts"),
    rootDir: root,
    webpackOverride: createWebpackOverride(root),
  })
  const targets: Target[] = []
  for (const video of videos.filter((v) => renderable.has(v.name))) {
    const inputProps = video.spec as unknown as Record<string, unknown>
    targets.push({
      id: video.id,
      inputProps,
      poster: video.spec.poster,
      extra: video.extra,
      // Runs calculateMetadata with the spec: duration, size and fps.
      composition: await selectComposition({
        serveUrl,
        id: EDIT_COMPOSITION,
        inputProps,
      }),
    })
  }
  if (all) {
    for (const composition of await getCompositions(serveUrl)) {
      if (composition.id === EDIT_COMPOSITION) continue
      targets.push({ id: composition.id, composition })
    }
  }

  const rendered: PreviewVideo[] = []
  for (const {
    id,
    composition,
    inputProps,
    poster: posterTime,
    extra,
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
    rendered.push({
      id,
      file,
      poster,
      width: composition.width,
      height: composition.height,
      fps: composition.fps,
      durationInSeconds: lengthInSeconds,
      sizeInBytes: statSync(path.join(outDir, file)).size,
      ...extra,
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
    videos: rendered,
  }
  writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  )
  console.log(`Wrote ${rendered.length} video(s) to ${outDir}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
