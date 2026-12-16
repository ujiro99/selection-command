import { describe, it, expect } from "vitest"
import { isSingleWord, normalizeWord } from "../word"

describe("normalizeWord", () => {
  it.each([
    ["word", "word"],
    ["(word),", "word"],
    ["  “quoted”  ", "quoted"],
    ["don't", "don't"],
  ])("HC-W-01: normalizes %s to %s", (text, expected) => {
    expect(normalizeWord(text)).toBe(expected)
  })
})

describe("isSingleWord", () => {
  it.each([
    ["hello", true],
    ["Hello.", true],
    ["well-known", true],
    ["don't", true],
    ["翻訳", true],
    ["Hello world", false],
    ["翻訳する", false],
    ["", false],
    ["   ", false],
    ["2024", false],
    ["v8", false],
    ["https://example.com", false],
    ["a".repeat(41), false],
  ])("HC-W-02: %s is a single word: %s", (text, expected) => {
    expect(isSingleWord(text, "ja")).toBe(expected)
  })
})
