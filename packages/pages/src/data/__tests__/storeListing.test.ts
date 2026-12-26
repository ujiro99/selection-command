import { describe, expect, it } from "vitest"
import { existsSync, readdirSync, readFileSync, statSync } from "fs"
import { join, resolve } from "path"

/** Chrome Web Store listing text, one folder per locale (store-listing/README.md). */
const LISTING_DIR = resolve(__dirname, "../../../store-listing")

/** Character limits of the Developer Dashboard fields. */
const LIMITS = {
  "title.txt": 75,
  "summary.txt": 132,
  "description.txt": 16000,
} as const

const locales = readdirSync(LISTING_DIR).filter((name) =>
  statSync(join(LISTING_DIR, name)).isDirectory(),
)

/** The text as pasted into the dashboard: the file without its final newline. */
function readField(locale: string, file: string): string {
  return readFileSync(join(LISTING_DIR, locale, file), "utf8").replace(
    /\r?\n$/,
    "",
  )
}

describe("store listing", () => {
  it("has at least one locale", () => {
    expect(locales.length).toBeGreaterThan(0)
  })

  describe.each(locales)("%s", (locale) => {
    it.each(Object.entries(LIMITS))(
      "%s exists and fits the dashboard limit of %i characters",
      (file, limit) => {
        const path = join(LISTING_DIR, locale, file)
        expect(existsSync(path)).toBe(true)
        const text = readField(locale, file)
        expect(text.trim().length).toBeGreaterThan(0)
        // Count code points, so an emoji counts as one character.
        expect([...text].length).toBeLessThanOrEqual(limit)
      },
    )

    it("keeps the title and summary on one line", () => {
      expect(readField(locale, "title.txt")).not.toMatch(/\n/)
      expect(readField(locale, "summary.txt")).not.toMatch(/\n/)
    })
  })
})
