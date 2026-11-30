import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
} from "../src/edit-spec/markdown"

/*
 * Converts an EditSpec Markdown file to JSON next to it
 * (specs/a.md -> specs/a.json). See docs/edit-spec.md, 5.
 */

const schemaPath = fileURLToPath(
  new URL("../schema/edit-spec.schema.json", import.meta.url),
)

/** Path of the JSON written for a Markdown file. */
export function specJsonPath(file: string): string {
  return file.replace(/\.md$/, "") + ".json"
}

/**
 * Convert `file` and write the JSON. Returns the JSON's path, or null after
 * printing the errors (with line numbers) to stderr.
 */
export function buildSpecFile(file: string): string | null {
  try {
    const spec = parseEditSpecMarkdown(readFileSync(file, "utf8"))
    const out = specJsonPath(file)
    const $schema = path
      .relative(path.dirname(path.resolve(out)), schemaPath)
      .split(path.sep)
      .join("/")
    writeFileSync(out, JSON.stringify({ $schema, ...spec }, null, 2) + "\n")
    console.log(`Wrote ${out}`)
    return out
  } catch (e) {
    if (e instanceof EditSpecMarkdownError) {
      for (const err of e.errors) {
        console.error(`${file}:${err.line}: ${err.message}`)
      }
    } else {
      console.error(`${file}: ${(e as Error).message}`)
    }
    return null
  }
}
