/*
 * Converts EditSpec Markdown files to JSON next to them
 * (specs/a.md -> specs/a.json). See docs/edit-spec.md, 5.
 *
 * Usage: vite-node scripts/build-spec.ts <file.md>...
 */
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
} from "../src/edit-spec/markdown"

const schemaPath = fileURLToPath(
  new URL("../schema/edit-spec.schema.json", import.meta.url),
)

const files = process.argv.slice(2)
if (files.length === 0) {
  console.error("Usage: yarn spec:build <file.md>...")
  process.exit(1)
}

let failed = false
for (const file of files) {
  try {
    const spec = parseEditSpecMarkdown(readFileSync(file, "utf8"))
    const out = file.replace(/\.md$/, "") + ".json"
    const $schema = path
      .relative(path.dirname(path.resolve(out)), schemaPath)
      .split(path.sep)
      .join("/")
    writeFileSync(out, JSON.stringify({ $schema, ...spec }, null, 2) + "\n")
    console.log(`Wrote ${out}`)
  } catch (e) {
    failed = true
    if (e instanceof EditSpecMarkdownError) {
      for (const err of e.errors) {
        console.error(`${file}:${err.line}: ${err.message}`)
      }
    } else {
      console.error(`${file}: ${(e as Error).message}`)
    }
  }
}
process.exit(failed ? 1 : 0)
