import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
} from "../src/edit-spec/markdown"
import { DEFAULT_LOCALE, type Locale } from "../src/i18n/locales"

/*
 * Converts an EditSpec Markdown file to JSON next to it
 * (specs/a.md -> specs/a.json). See docs/edit-spec.md, 5.
 */

const schemaPath = fileURLToPath(
  new URL("../schema/edit-spec.schema.json", import.meta.url),
)

/**
 * Path of the JSON written for a Markdown file: specs/a.json, or
 * specs/a.ja.json for another language.
 */
export function specJsonPath(file: string, locale?: Locale): string {
  const suffix = locale && locale !== DEFAULT_LOCALE ? `.${locale}` : ""
  return file.replace(/\.md$/, "") + suffix + ".json"
}

/**
 * Convert `file` and write the JSON, with `locale` set when given. Returns
 * the JSON's path, or null after printing the errors (with line numbers)
 * to stderr.
 */
export function buildSpecFile(file: string, locale?: Locale): string | null {
  try {
    const parsed = parseEditSpecMarkdown(readFileSync(file, "utf8"))
    const spec = locale ? { ...parsed, locale } : parsed
    const out = specJsonPath(file, locale)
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
