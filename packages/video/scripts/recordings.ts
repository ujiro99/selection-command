/*
 * Keeps the screen recordings of the EditSpec videos on a GitHub Release,
 * so that CI can render them (public/recordings/ is not in git).
 *
 *   yarn recordings:upload public/recordings/01-search.mov ...
 *   yarn recordings:download            # recordings used by specs/*.md
 *
 * Assets are named by file name and land in public/recordings/<name>.
 * The release (tag RELEASE_TAG) is a pre-release, never "Latest", and its
 * tag doesn't match the `v*` tags that start release.yml.
 * Needs the GitHub CLI (`gh`), logged in (or GH_TOKEN on CI).
 */
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseEditSpecMarkdown } from "../src/edit-spec/markdown"
import { recordingAssetName, specRecordings } from "../src/preview/specs"

const RELEASE_TAG = "video-recordings"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const recordingsDir = path.join(root, "public/recordings")

function gh(args: string[]): string {
  return execFileSync("gh", args, {
    cwd: root,
    encoding: "utf8",
    // Keep "release not found" etc. out of the log; failures throw.
    stdio: ["ignore", "pipe", "pipe"],
  })
}

type Asset = { name: string; size: number }

/** Assets of the release, or null if the release doesn't exist. */
function releaseAssets(): Asset[] | null {
  try {
    const json = gh(["release", "view", RELEASE_TAG, "--json", "assets"])
    return (JSON.parse(json) as { assets: Asset[] }).assets
  } catch {
    return null
  }
}

/** Recordings used by the clips of every specs/*.md. */
function recordingsOfSpecs(): string[] {
  const dir = path.join(root, "specs")
  const srcs = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .flatMap((f) =>
      specRecordings(
        parseEditSpecMarkdown(readFileSync(path.join(dir, f), "utf8")),
      ),
    )
  return [...new Set(srcs)]
}

function upload(files: string[]) {
  if (files.length === 0) {
    console.error("Usage: yarn recordings:upload <file>...")
    process.exit(1)
  }
  for (const file of files) {
    if (!existsSync(file)) {
      console.error(`${file} does not exist`)
      process.exit(1)
    }
    // GitHub renames assets with other characters (e.g. spaces), so the
    // asset would not be found by its file name on download.
    if (!/^[A-Za-z0-9._-]+$/.test(path.basename(file))) {
      console.error(
        `${path.basename(file)}: use only letters, digits, ".", "_" and "-" in the file name`,
      )
      process.exit(1)
    }
  }
  if (releaseAssets() === null) {
    gh([
      "release",
      "create",
      RELEASE_TAG,
      "--prerelease",
      "--latest=false",
      "--title",
      "Video recordings",
      "--notes",
      "Screen recordings for the EditSpec videos of packages/video " +
        "(see packages/video/docs/edit-spec.md). Not a release of the extension.",
    ])
    console.log(`Created the release ${RELEASE_TAG}`)
  }
  // --clobber replaces an asset of the same name.
  execFileSync(
    "gh",
    ["release", "upload", RELEASE_TAG, ...files, "--clobber"],
    {
      cwd: root,
      stdio: "inherit",
    },
  )
  for (const file of files) {
    console.log(
      `Uploaded ${path.basename(file)}: use it as recordings/${path.basename(file)}`,
    )
  }
}

/**
 * Download the recordings used by the specs that are on the release and
 * not here yet (or differ in size). Recordings not on the release are
 * reported; the preview skips the specs that use them.
 */
function download() {
  const assets = releaseAssets() ?? []
  const byName = new Map(assets.map((a) => [a.name, a]))
  let missing = 0
  for (const src of recordingsOfSpecs()) {
    const name = recordingAssetName(src)
    const asset = name ? byName.get(name) : undefined
    if (!name || !asset) {
      console.warn(`Not on the release ${RELEASE_TAG}: ${src}`)
      missing++
      continue
    }
    const local = path.join(recordingsDir, name)
    if (existsSync(local) && statSync(local).size === asset.size) {
      console.log(`Up to date: ${src}`)
      continue
    }
    console.log(`Downloading ${src}...`)
    gh([
      "release",
      "download",
      RELEASE_TAG,
      "--pattern",
      name,
      "--dir",
      recordingsDir,
      "--clobber",
    ])
  }
  if (missing > 0) {
    console.warn(
      `${missing} recording(s) are missing; specs that use them are not rendered.`,
    )
  }
}

const [command, ...args] = process.argv.slice(2)
switch (command) {
  case "upload":
    upload(args)
    break
  case "download":
    download()
    break
  default:
    console.error("Usage: vite-node scripts/recordings.ts upload|download")
    process.exit(1)
}
