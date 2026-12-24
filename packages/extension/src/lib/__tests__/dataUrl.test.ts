import { describe, it, expect } from "vitest"
import { bytesToDataUrl, isDataUrl } from "../dataUrl"

describe("bytesToDataUrl", () => {
  it("DU-01: encodes bytes with the given MIME type", () => {
    expect(bytesToDataUrl(new Uint8Array([97, 98, 99]), "image/png")).toBe(
      "data:image/png;base64,YWJj",
    )
  })

  it("DU-02: encodes bytes outside the ASCII range", () => {
    expect(bytesToDataUrl(new Uint8Array([0xff, 0x00]), "image/png")).toBe(
      "data:image/png;base64,/wA=",
    )
  })

  it("DU-03: encodes bytes across the chunk boundary", () => {
    const bytes = new Uint8Array(0x8000 * 2 + 3).map((_, i) => i % 256)
    const expected = btoa(
      Array.from(bytes, (b) => String.fromCharCode(b)).join(""),
    )

    expect(bytesToDataUrl(bytes, "image/png")).toBe(
      `data:image/png;base64,${expected}`,
    )
  })
})

describe("isDataUrl", () => {
  it("DU-04: accepts base64 and URL-encoded data URLs", () => {
    expect(isDataUrl("data:image/png;base64,aaa")).toBe(true)
    expect(isDataUrl("data:image/svg+xml,%3Csvg%3E%3C/svg%3E")).toBe(true)
  })

  it("DU-05: rejects other URLs", () => {
    expect(isDataUrl("https://example.com/icon.png")).toBe(false)
    expect(isDataUrl("")).toBe(false)
  })
})
