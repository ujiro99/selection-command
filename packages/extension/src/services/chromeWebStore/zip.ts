/**
 * Reads one file from a ZIP archive, to check the manifest.json version of the
 * package before it is uploaded. Supports stored and deflated entries, which
 * covers what npm-build-zip writes. The raw-deflate decoder is passed in, so
 * this module stays free of Node.js APIs (the publish script passes
 * zlib.inflateRawSync).
 */

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const METHOD_STORED = 0
const METHOD_DEFLATED = 8

export class ZipReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ZipReadError"
  }
}

export type InflateRaw = (data: Uint8Array) => Uint8Array

function findEndOfCentralDirectory(view: DataView): number {
  // The record is 22 bytes plus a comment of up to 65535 bytes.
  const min = Math.max(0, view.byteLength - 22 - 0xffff)
  for (let i = view.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) return i
  }
  throw new ZipReadError("Not a ZIP file (no end of central directory).")
}

/** Returns the content of the entry, or undefined when there is none. */
export function readZipEntry(
  zip: Uint8Array,
  name: string,
  inflateRaw: InflateRaw,
): Uint8Array | undefined {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const eocd = findEndOfCentralDirectory(view)
  const entryCount = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  const decoder = new TextDecoder()

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new ZipReadError("Broken ZIP central directory.")
    }
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const entryName = decoder.decode(
      zip.subarray(offset + 46, offset + 46 + nameLength),
    )

    if (entryName === name) {
      if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
        throw new ZipReadError(`Broken ZIP local header of ${name}.`)
      }
      const dataStart =
        localOffset +
        30 +
        view.getUint16(localOffset + 26, true) +
        view.getUint16(localOffset + 28, true)
      const data = zip.subarray(dataStart, dataStart + compressedSize)
      if (method === METHOD_STORED) return data
      if (method === METHOD_DEFLATED) return inflateRaw(data)
      throw new ZipReadError(`Unsupported ZIP compression method ${method}.`)
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  return undefined
}

export type PackageManifest = {
  version: string
  /** The public key that fixes the extension ID, when the build added one. */
  key?: string
}

/** The version and key of manifest.json at the root of the ZIP. */
export function readPackageManifest(
  zip: Uint8Array,
  inflateRaw: InflateRaw,
): PackageManifest {
  const manifest = readZipEntry(zip, "manifest.json", inflateRaw)
  if (!manifest) {
    throw new ZipReadError("The ZIP has no manifest.json at its root.")
  }
  const json = JSON.parse(new TextDecoder().decode(manifest)) as {
    version?: unknown
    key?: unknown
  }
  if (typeof json.version !== "string") {
    throw new ZipReadError("manifest.json in the ZIP has no version.")
  }
  return {
    version: json.version,
    key: typeof json.key === "string" ? json.key : undefined,
  }
}

/**
 * The extension ID that Chrome derives from a manifest "key": the first 32
 * hex digits of the SHA-256 of the public key, with 0-f mapped to a-p.
 */
export async function extensionIdFromKey(key: string): Promise<string> {
  const der = Uint8Array.from(atob(key.replace(/\s+/g, "")), (c) =>
    c.charCodeAt(0),
  )
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", der))
  let id = ""
  for (const b of hash.subarray(0, 16)) {
    id += String.fromCharCode(97 + (b >> 4), 97 + (b & 0x0f))
  }
  return id
}
