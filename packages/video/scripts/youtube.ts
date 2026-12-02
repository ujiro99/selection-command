/*
 * Writes the files for uploading an EditSpec video to YouTube, in each
 * language of the spec (docs/edit-spec.md, 3.9):
 *
 *   <out>/<name>/<locale>/title.txt        `### <locale>` of ## YouTube
 *   <out>/<name>/<locale>/description.txt  ({{chapters}} filled in)
 *   <out>/<name>/<locale>/subtitles.srt    the captions (and card texts)
 *
 * `--locale` is the language of the uploaded video (default: the first of
 * `videoLocales`, or en). Subtitles in that language leave out the title
 * cards and end card, which are on the screen already.
 *
 * Usage: vite-node scripts/youtube.ts <file.md> [--locale en] [--out out/youtube]
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
} from "../src/edit-spec/markdown"
import type { EditSpec } from "../src/edit-spec/schema"
import { DEFAULT_LOCALE, LOCALES, isLocale } from "../src/i18n/locales"
import { formatSrt, youtubeFiles } from "../src/youtube/youtube"

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  if (i >= 0) return process.argv[i + 1]
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`))
  return eq?.slice(name.length + 3)
}

const file = process.argv.slice(2).find((a) => a.endsWith(".md"))
if (!file) {
  console.error(
    "Usage: yarn youtube specs/<name>.md [--locale en] [--out out/youtube]",
  )
  process.exit(1)
}

let spec: EditSpec
try {
  spec = parseEditSpecMarkdown(readFileSync(file, "utf8"))
} catch (e) {
  if (e instanceof EditSpecMarkdownError) {
    for (const err of e.errors)
      console.error(`${file}:${err.line}: ${err.message}`)
  } else {
    console.error(`${file}: ${(e as Error).message}`)
  }
  process.exit(1)
}

const localeArg = arg("locale")
if (localeArg !== undefined && !isLocale(localeArg)) {
  console.error(`--locale must be one of ${LOCALES.join(", ")}`)
  process.exit(1)
}
const videoLocale = localeArg ?? spec.videoLocales?.[0] ?? DEFAULT_LOCALE
const name = path.basename(file, ".md")
const outDir = path.resolve(arg("out") ?? "out/youtube", name)

if (!spec.youtube) {
  console.warn(
    `${file}: no ## YouTube section; writing the subtitles only (docs/edit-spec.md, 5.4)`,
  )
}

try {
  const files = youtubeFiles(spec, videoLocale)
  rmSync(outDir, { recursive: true, force: true })
  const shown = new Set<string>()
  for (const { locale, metadata, cues, warnings } of files) {
    const dir = path.join(outDir, locale)
    mkdirSync(dir, { recursive: true })
    if (metadata) {
      writeFileSync(path.join(dir, "title.txt"), metadata.title + "\n")
      writeFileSync(
        path.join(dir, "description.txt"),
        metadata.description + "\n",
      )
    }
    writeFileSync(path.join(dir, "subtitles.srt"), formatSrt(cues))
    // Warnings about the video itself repeat in every language.
    for (const w of warnings.filter((w) => !shown.has(w))) {
      shown.add(w)
      console.warn(`[${locale}] ${w}`)
    }
    console.log(
      `Wrote ${path.relative(process.cwd(), dir)}/ (${cues.length} subtitles)`,
    )
  }
} catch (e) {
  console.error(`${file}: ${(e as Error).message}`)
  process.exit(1)
}
