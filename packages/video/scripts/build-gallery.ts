/*
 * Build index.html of the preview gallery, and prune old previews.
 *
 * Usage: vite-node scripts/build-gallery.ts <root> [--keep 3] [--branches-file f]
 *
 * <root> contains <branch-slug>/<short-sha>/manifest.json directories.
 * --keep:          renders kept per branch (older ones are deleted)
 * --branches-file: newline-separated live branch names; previews of other
 *                  branches are deleted
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import {
  renderGalleryHtml,
  selectStale,
  type PreviewEntry,
} from "../src/preview/gallery"
import type { PreviewManifest } from "../src/preview/manifest"

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const subdirs = (dir: string) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => d.name)

function readEntries(root: string): PreviewEntry[] {
  const entries: PreviewEntry[] = []
  for (const branchDir of subdirs(root)) {
    for (const renderDir of subdirs(path.join(root, branchDir))) {
      const file = path.join(root, branchDir, renderDir, "manifest.json")
      if (!existsSync(file)) continue
      const manifest = JSON.parse(readFileSync(file, "utf8")) as PreviewManifest
      entries.push({ dir: `${branchDir}/${renderDir}`, manifest })
    }
  }
  return entries
}

const root = process.argv[2]
if (!root || root.startsWith("--")) {
  console.error("Usage: build-gallery.ts <root> [--keep N] [--branches-file f]")
  process.exit(1)
}
const keep = Number(arg("keep") ?? "3")
// A typo here would otherwise delete every render (slice(NaN) === slice(0)).
if (!Number.isInteger(keep) || keep < 1) {
  console.error(`--keep must be a positive integer: ${arg("keep")}`)
  process.exit(1)
}
const branchesFile = arg("branches-file")
const liveBranches = branchesFile
  ? new Set(
      readFileSync(branchesFile, "utf8")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    )
  : undefined

let entries = readEntries(root)
const stale = selectStale(entries, keep, liveBranches)
for (const entry of stale) {
  rmSync(path.join(root, entry.dir), { recursive: true, force: true })
  console.log(`Removed ${entry.dir}`)
}
// Remove branch directories left empty.
for (const branchDir of subdirs(root)) {
  if (subdirs(path.join(root, branchDir)).length === 0) {
    rmSync(path.join(root, branchDir), { recursive: true, force: true })
  }
}
entries = entries.filter((e) => !stale.includes(e))
writeFileSync(path.join(root, "index.html"), renderGalleryHtml(entries))
console.log(
  `Wrote ${path.join(root, "index.html")} (${entries.length} render(s))`,
)
