/** Bytes per String.fromCharCode call, well below the argument limit. */
const CHUNK_SIZE = 0x8000

/**
 * Checks whether the string is a data URL, which embeds the image itself and
 * so needs no caching, whether its data is base64 or URL-encoded.
 */
export const isDataUrl = (str: string): boolean => str.startsWith("data:")

/** Encodes bytes as a base64 data URL. */
export const bytesToDataUrl = (bytes: Uint8Array, mimeType: string): string => {
  // Convert in chunks to avoid an intermediate array of one string per byte.
  let binary = ""
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE))
  }
  return `data:${mimeType};base64,${btoa(binary)}`
}
