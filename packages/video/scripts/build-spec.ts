/*
 * Converts EditSpec Markdown files to JSON next to them
 * (specs/a.md -> specs/a.json). See docs/edit-spec.md, 5.
 *
 * Usage: vite-node scripts/build-spec.ts <file.md>...
 */
import { buildSpecFile } from "./spec-file"

const files = process.argv.slice(2)
if (files.length === 0) {
  console.error("Usage: yarn spec:build <file.md>...")
  process.exit(1)
}

const results = files.map((file) => buildSpecFile(file))
process.exit(results.includes(null) ? 1 : 0)
