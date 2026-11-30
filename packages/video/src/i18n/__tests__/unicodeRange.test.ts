import { describe, expect, it } from "vitest"
import { collectText } from "../fonts"
import { parseUnicodeRange, subsetsForText } from "../unicodeRange"

describe("parseUnicodeRange", () => {
  it("parses single code points and ranges", () => {
    expect(parseUnicodeRange("U+20, U+3041-307f, U+ff0c")).toEqual([
      [0x20, 0x20],
      [0x3041, 0x307f],
      [0xff0c, 0xff0c],
    ])
  })
})

describe("subsetsForText", () => {
  const ranges = {
    "[0]": "U+20, U+3041-307f",
    "[1]": "U+691c, U+7d22",
    "[2]": "U+4e00-4e10",
    latin: "U+0000-00FF",
  }

  it("returns the chunks that contain the CJK characters", () => {
    // ぁ-み in [0], 検 (U+691c) and 索 (U+7d22) in [1]
    expect(subsetsForText(ranges, "検索します")).toEqual(["[0]", "[1]"])
  })

  it("ignores Latin text, even when a chunk covers it", () => {
    // "[0]" contains the space, but Latin is drawn by the UI font.
    expect(subsetsForText(ranges, "Search it")).toEqual([])
  })

  it("never returns named subsets", () => {
    expect(subsetsForText(ranges, "一 Chrome")).toEqual(["[2]"])
  })
})

describe("collectText", () => {
  it("joins every string in a nested object", () => {
    expect(collectText({ a: "x", b: { c: ["y", "z"] }, n: 1 })).toBe("xyz")
  })
})
