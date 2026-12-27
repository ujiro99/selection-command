import { describe, it, expect, vi } from "vitest"
import { readManifestVersion, readZipEntry } from "../zip"

type Entry = { name: string; data: Uint8Array; method?: number }

/** Builds a minimal ZIP. Entries are written as given (no compression). */
function buildZip(entries: Entry[]): Uint8Array {
  const enc = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const { name, data, method = 0 } of entries) {
    const nameBytes = enc.encode(name)
    const local = new Uint8Array(30 + nameBytes.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(8, method, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(data, 30 + nameBytes.length)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(10, method, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)

    locals.push(local)
    centrals.push(central)
    offset += local.length
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const out = new Uint8Array(offset + centralSize + eocd.length)
  let pos = 0
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

const bytes = (s: string) => new TextEncoder().encode(s)
// Compare as text: the entry is a view into the ZIP buffer, which toEqual
// does not treat as equal to a new Uint8Array.
const text = (b: Uint8Array | undefined) =>
  b ? new TextDecoder().decode(b) : undefined
const noInflate = () => {
  throw new Error("not expected")
}

describe("readZipEntry", () => {
  it("reads a stored entry", () => {
    const zip = buildZip([
      { name: "a.txt", data: bytes("A") },
      { name: "manifest.json", data: bytes("{}") },
    ])
    expect(text(readZipEntry(zip, "manifest.json", noInflate))).toBe("{}")
  })

  it("inflates a deflated entry", () => {
    const zip = buildZip([{ name: "x", data: bytes("raw"), method: 8 }])
    const inflate = vi.fn((data: Uint8Array) => bytes(`inflated ${text(data)}`))

    expect(text(readZipEntry(zip, "x", inflate))).toBe("inflated raw")
  })

  it("returns undefined for a missing entry", () => {
    const zip = buildZip([{ name: "a.txt", data: bytes("A") }])
    expect(readZipEntry(zip, "manifest.json", noInflate)).toBeUndefined()
  })

  it("throws for a non-ZIP file", () => {
    expect(() =>
      readZipEntry(new Uint8Array(30), "manifest.json", noInflate),
    ).toThrow(/Not a ZIP/)
  })
})

describe("readManifestVersion", () => {
  it("reads the version", () => {
    const zip = buildZip([
      { name: "manifest.json", data: bytes('{"version":"1.6.0"}') },
    ])
    expect(readManifestVersion(zip, noInflate)).toBe("1.6.0")
  })

  it("ignores a manifest.json that is not at the root", () => {
    const zip = buildZip([
      { name: "src/manifest.json", data: bytes('{"version":"1.6.0"}') },
    ])
    expect(() => readManifestVersion(zip, noInflate)).toThrow(/no manifest/)
  })
})
