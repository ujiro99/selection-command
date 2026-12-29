/**
 * Reads and checks the manifest.json of the package ZIP before it is uploaded.
 * The ZIP reader supports stored and deflated entries, which covers what
 * npm-build-zip writes.
 */
import { createHash } from "crypto"
import { inflateRawSync } from "zlib"

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const METHOD_STORED = 0
const METHOD_DEFLATED = 8

function findEndOfCentralDirectory(view: DataView): number {
  // The record is 22 bytes plus a comment of up to 65535 bytes.
  const min = Math.max(0, view.byteLength - 22 - 0xffff)
  for (let i = view.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) return i
  }
  throw new Error("Not a ZIP file (no end of central directory).")
}

/** Returns the content of the entry, or undefined when there is none. */
export function readZipEntry(
  zip: Uint8Array,
  name: string,
): Uint8Array | undefined {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const eocd = findEndOfCentralDirectory(view)
  const entryCount = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  const decoder = new TextDecoder()

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new Error("Broken ZIP central directory.")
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
        throw new Error(`Broken ZIP local header of ${name}.`)
      }
      const dataStart =
        localOffset +
        30 +
        view.getUint16(localOffset + 26, true) +
        view.getUint16(localOffset + 28, true)
      const data = zip.subarray(dataStart, dataStart + compressedSize)
      if (method === METHOD_STORED) return data
      if (method === METHOD_DEFLATED) return inflateRawSync(data)
      throw new Error(`Unsupported ZIP compression method ${method}.`)
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  return undefined
}

type PackageManifest = {
  version: string
  /** The public key that fixes the extension ID, when the build added one. */
  key?: string
}

/** The version and key of manifest.json at the root of the ZIP. */
export function readPackageManifest(zip: Uint8Array): PackageManifest {
  const manifest = readZipEntry(zip, "manifest.json")
  if (!manifest) {
    throw new Error("The ZIP has no manifest.json at its root.")
  }
  const json = JSON.parse(new TextDecoder().decode(manifest)) as {
    version?: unknown
    key?: unknown
  }
  if (typeof json.version !== "string") {
    throw new Error("manifest.json in the ZIP has no version.")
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
export function extensionIdFromKey(key: string): string {
  const hex = createHash("sha256")
    .update(Buffer.from(key, "base64"))
    .digest("hex")
  return hex
    .slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(97 + Number.parseInt(c, 16)))
}

/** Checks that the manifest "key" gives the extension ID of the store item. */
export function assertKeyMatchesItem(key: string, itemId: string): void {
  const keyId = extensionIdFromKey(key)
  if (keyId !== itemId) {
    throw new Error(
      `The extension key is for ${keyId}, not ${itemId}. ` +
        "Check EXTENSION_KEY and CWS_EXTENSION_ID.",
    )
  }
}

/**
 * Checks the manifest.json in the ZIP: the version must be the local one, and
 * the "key" must be the one of the store item. A ZIP without a key was built
 * without the release env, so it is rejected unless allowMissingKey is set.
 */
export function assertPackage(
  zip: Uint8Array,
  localVersion: string,
  itemId: string,
  { allowMissingKey = false }: { allowMissingKey?: boolean } = {},
): void {
  const { version, key } = readPackageManifest(zip)
  if (version !== localVersion) {
    throw new Error(
      `The ZIP is version ${version}, but manifest.json here is ${localVersion}.`,
    )
  }
  if (key) {
    assertKeyMatchesItem(key, itemId)
  } else if (!allowMissingKey) {
    throw new Error(
      "manifest.json in the ZIP has no key, so it was probably built without " +
        "the release env (EXTENSION_KEY, analytics, Sentry). " +
        "Use --build or the ZIP of the GitHub Release, or pass --allow-missing-build-env.",
    )
  }
}
