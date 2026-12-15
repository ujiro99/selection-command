import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  EditSpecMarkdownError,
  parseEditSpecMarkdown,
} from "../src/edit-spec/markdown"
import { DEFAULT_LOCALE, type Locale } from "../src/i18n/locales"
import { youtubeVideoSpec } from "../src/preview/specs"

/*
 * Converts an EditSpec Markdown file to JSON next to it
 * (specs/a.md -> specs/a.json). See docs/edit-spec.md, 5.
 */

const schemaPath = fileURLToPath(
  new URL("../schema/edit-spec.schema.json", import.meta.url),
)

/** Which video of the spec to write the JSON for. */
export type SpecVariant = { locale?: Locale; youtube?: boolean }

/**
 * Path of the JSON written for a Markdown file: specs/a.json,
 * specs/a.ja.json for another language, specs/a.youtube.json for the
 * YouTube edition.
 */
export function specJsonPath(
  file: string,
  { locale, youtube }: SpecVariant = {},
): string {
  const suffix = youtube
    ? ".youtube"
    : locale && locale !== DEFAULT_LOCALE
      ? `.${locale}`
      : ""
  return file.replace(/\.md$/, "") + suffix + ".json"
}

/**
 * Convert `file` and write the JSON, with `locale` set when given, or as
 * the YouTube edition (English, no captions, its output). Returns the
 * JSON's path, or null after printing the errors (with line numbers) to
 * stderr.
 */
export function buildSpecFile(
  file: string,
  variant: SpecVariant = {},
): string | null {
  try {
    const parsed = parseEditSpecMarkdown(readFileSync(file, "utf8"))
    if (variant.youtube && !parsed.youtube) {
      throw new Error("--youtube needs a ## YouTube section")
    }
    const spec = variant.youtube
      ? youtubeVideoSpec(parsed)
      : variant.locale
        ? { ...parsed, locale: variant.locale }
        : parsed
    const out = specJsonPath(file, variant)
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
