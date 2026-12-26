import { describe, expect, it } from "vitest"
import { existsSync, readdirSync, readFileSync, statSync } from "fs"
import { join, resolve } from "path"

/** Chrome Web Store description text, one folder per locale (store-listing/README.md). */
const LISTING_DIR = resolve(__dirname, "../../../store-listing")

/**
 * The extension's locale files. The store takes the listing title and
 * summary from the manifest's `name` and `description`, which point at
 * `extName` and `extDescription` here.
 */
const EXTENSION_LOCALES_DIR = resolve(
  __dirname,
  "../../../../extension/public/_locales",
)

/** Character limits of the manifest fields and the store's description. */
const NAME_LIMIT = 75
const SUMMARY_LIMIT = 132
const DESCRIPTION_LIMIT = 16000

function directories(dir: string): string[] {
  return readdirSync(dir).filter((name) =>
    statSync(join(dir, name)).isDirectory(),
  )
}

/** Count code points, so an emoji counts as one character. */
function length(text: string): number {
  return [...text].length
}

describe("manifest name and description", () => {
  const locales = directories(EXTENSION_LOCALES_DIR)

  it("has locale files", () => {
    expect(locales.length).toBeGreaterThan(0)
  })

  describe.each(locales)("%s", (locale) => {
    const messages = JSON.parse(
      readFileSync(
        join(EXTENSION_LOCALES_DIR, locale, "messages.json"),
        "utf8",
      ),
    ) as Record<string, { message: string } | undefined>

    it(`extName fits ${NAME_LIMIT} characters`, () => {
      const name = messages.extName?.message ?? ""
      expect(name.trim().length).toBeGreaterThan(0)
      expect(length(name)).toBeLessThanOrEqual(NAME_LIMIT)
    })

    it(`extDescription fits ${SUMMARY_LIMIT} characters`, () => {
      const description = messages.extDescription?.message ?? ""
      expect(description.trim().length).toBeGreaterThan(0)
      expect(length(description)).toBeLessThanOrEqual(SUMMARY_LIMIT)
    })
  })
})

describe("store listing description", () => {
  const locales = directories(LISTING_DIR)

  it("has at least one locale", () => {
    expect(locales.length).toBeGreaterThan(0)
  })

  it.each(locales)(
    `%s/description.txt exists and fits ${DESCRIPTION_LIMIT} characters`,
    (locale) => {
      const path = join(LISTING_DIR, locale, "description.txt")
      expect(existsSync(path)).toBe(true)
      // The text as pasted into the dashboard: without the final newline.
      const text = readFileSync(path, "utf8").replace(/\r?\n$/, "")
      expect(text.trim().length).toBeGreaterThan(0)
      expect(length(text)).toBeLessThanOrEqual(DESCRIPTION_LIMIT)
    },
  )
})
