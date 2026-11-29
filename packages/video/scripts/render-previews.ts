/*
 * Render every composition to <out>/<id>.mp4 with a poster image and write
 * <out>/manifest.json (see src/preview/manifest.ts).
 *
 * Usage: vite-node scripts/render-previews.ts [--out out/preview]
 * Commit info comes from GITHUB_* variables on CI, or from git locally.
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { bundle } from "@remotion/bundler"
import { getCompositions, renderMedia, renderStill } from "@remotion/renderer"
import type { PreviewManifest, PreviewVideo } from "../src/preview/manifest"

const SKIPPED_COMPOSITIONS = ["Edit"]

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

async function main() {
  const outDir = path.resolve(root, arg("out", "out/preview"))
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  console.log("Bundling...")
  const serveUrl = await bundle({
    entryPoint: path.join(root, "src/index.ts"),
    rootDir: root,
  })
  // "Edit" renders local recordings given as props, so it has no preview.
  const compositions = (await getCompositions(serveUrl)).filter(
    (c) => !SKIPPED_COMPOSITIONS.includes(c.id),
  )

  const videos: PreviewVideo[] = []
  for (const composition of compositions) {
    const file = `${composition.id}.mp4`
    const poster = `${composition.id}.jpg`
    console.log(`Rendering ${composition.id}...`)
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      crf: 18,
      imageFormat: "jpeg",
      jpegQuality: 95,
      outputLocation: path.join(outDir, file),
    })
    await renderStill({
      composition,
      serveUrl,
      // Late enough to show the result of the demo, before the end card.
      frame: Math.floor(composition.durationInFrames * 0.7),
      imageFormat: "jpeg",
      jpegQuality: 85,
      output: path.join(outDir, poster),
    })
    videos.push({
      id: composition.id,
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
