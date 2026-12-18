import { describe, test, expect } from "vitest"
import { existsSync, readFileSync } from "fs"
import { resolve } from "path"
import { normalizeBanner } from "@shared"

// Validates public/data/banners.json, the config the extension fetches to
// show banners on its options page (#656). An entry the extension would
// reject is silently hidden there, so catch it here instead.
const PUBLIC_DIR = resolve(__dirname, "../../../public")
const raw = JSON.parse(
  readFileSync(resolve(PUBLIC_DIR, "data/banners.json"), "utf-8"),
)
const banners: unknown[] = raw.banners

describe("banners.json", () => {
  test("BNJ-01: has a banners array", () => {
    expect(Array.isArray(banners)).toBe(true)
  })

  test("BNJ-02: banner ids are unique", () => {
    const ids = banners.map((b) => (b as { id: string }).id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test.each(banners.map((b) => [(b as { id: string }).id, b]))(
    "BNJ-03: %s is valid and its images exist",
    (_, banner) => {
      const normalized = normalizeBanner(banner)
      expect(normalized).not.toBeNull()
      // Every locale must survive validation, not only "en".
      const rawContent = (banner as { content: object }).content
      expect(Object.keys(normalized!.content)).toEqual(Object.keys(rawContent))
      for (const content of Object.values(normalized!.content)) {
        for (const image of [content.image, content.imageDark]) {
          if (image)
            expect(existsSync(resolve(PUBLIC_DIR, `.${image}`))).toBe(true)
        }
      }
    },
  )
})
