import { deflateRawSync } from "zlib"
import { describe, it, expect } from "vitest"
import {
  assertKeyMatchesItem,
  assertPackage,
  extensionIdFromKey,
  readPackageManifest,
  readZipEntry,
} from "../zip"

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

describe("readZipEntry", () => {
  it("reads a stored entry", () => {
    const zip = buildZip([
      { name: "a.txt", data: bytes("A") },
      { name: "manifest.json", data: bytes("{}") },
    ])
    expect(text(readZipEntry(zip, "manifest.json"))).toBe("{}")
  })

  it("inflates a deflated entry", () => {
    const zip = buildZip([
      { name: "x", data: deflateRawSync(bytes("raw")), method: 8 },
    ])
    expect(text(readZipEntry(zip, "x"))).toBe("raw")
  })

  it("returns undefined for a missing entry", () => {
    const zip = buildZip([{ name: "a.txt", data: bytes("A") }])
    expect(readZipEntry(zip, "manifest.json")).toBeUndefined()
  })

  it("throws for a non-ZIP file", () => {
    expect(() => readZipEntry(new Uint8Array(30), "manifest.json")).toThrow(
      /Not a ZIP/,
    )
  })
})

describe("readPackageManifest", () => {
  it("reads the version and the key", () => {
    const zip = buildZip([
      {
        name: "manifest.json",
        data: bytes('{"version":"1.6.0","key":"KEY"}'),
      },
    ])
    expect(readPackageManifest(zip)).toEqual({
      version: "1.6.0",
      key: "KEY",
    })
  })

  it("has no key when the manifest has none", () => {
    const zip = buildZip([
      { name: "manifest.json", data: bytes('{"version":"1.6.0"}') },
    ])
    expect(readPackageManifest(zip).key).toBeUndefined()
  })

  it("ignores a manifest.json that is not at the root", () => {
    const zip = buildZip([
      { name: "src/manifest.json", data: bytes('{"version":"1.6.0"}') },
    ])
    expect(() => readPackageManifest(zip)).toThrow(/no manifest/)
  })
})

describe("extensionIdFromKey", () => {
  it("derives the ID from the SHA-256 of the key", () => {
    // Bytes "abc": SHA-256 starts with ba7816bf8f01cfea414140de5dae2223.
    const id = extensionIdFromKey(btoa("abc"))
    expect(id).toBe("lkhibglpipabmpokebebeanofnkocccd")
    expect(id).toMatch(/^[a-p]{32}$/)
  })

  it("ignores line breaks in the key", () => {
    const key = btoa("abcdefghijklmnop")
    const wrapped = `${key.slice(0, 8)}\n${key.slice(8)}`
    expect(extensionIdFromKey(wrapped)).toBe(extensionIdFromKey(key))
  })
})

describe("assertKeyMatchesItem", () => {
  const key = btoa("abc")

  it("accepts the ID of the key", () => {
    expect(() =>
      assertKeyMatchesItem(key, extensionIdFromKey(key)),
    ).not.toThrow()
  })

  it("rejects another ID", () => {
    expect(() => assertKeyMatchesItem(key, "other")).toThrow(/not other/)
  })
})

describe("assertPackage", () => {
  const key = btoa("abc")
  const itemId = extensionIdFromKey(key)
  const packageZip = (manifest: object) =>
    buildZip([{ name: "manifest.json", data: bytes(JSON.stringify(manifest)) }])

  it("accepts the version and key of the store item", () => {
    expect(() =>
      assertPackage(packageZip({ version: "1.6.0", key }), "1.6.0", itemId),
    ).not.toThrow()
  })

  it("rejects a package without a key unless it is allowed", () => {
    const keyless = packageZip({ version: "1.6.0" })
    expect(() => assertPackage(keyless, "1.6.0", itemId)).toThrow(/no key/)
    expect(() =>
      assertPackage(keyless, "1.6.0", itemId, { allowMissingKey: true }),
    ).not.toThrow()
  })

  it("rejects another version", () => {
    expect(() =>
      assertPackage(packageZip({ version: "1.5.9" }), "1.6.0", itemId),
    ).toThrow(/version 1.5.9/)
  })

  it("rejects the key of another item", () => {
    expect(() =>
      assertPackage(packageZip({ version: "1.6.0", key }), "1.6.0", "other"),
    ).toThrow(/not other/)
  })
})
