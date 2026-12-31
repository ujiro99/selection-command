import type { VisualSearchProvider } from "../types"

export const BING_VISUAL_SEARCH_UPLOAD_URL =
  "https://www.bing.com/images/search?view=detailv2&iss=sbiupload&FORM=SBIHMP"

const BING_SEARCH_HOST = "www.bing.com"
const BING_IMAGE_SEARCH_PATH = "/images/search"
const BING_WEB_SEARCH_PATH = "/search"

export type BingVisualSearchErrorCode =
  | "INVALID_INPUT"
  | "HTTP_ERROR"
  | "UNEXPECTED_REDIRECT"

export class BingVisualSearchError extends Error {
  readonly code: BingVisualSearchErrorCode
  readonly status?: number

  constructor(
    code: BingVisualSearchErrorCode,
    message: string,
    status?: number,
  ) {
    super(message)
    this.name = "BingVisualSearchError"
    this.code = code
    this.status = status
  }
}

const readBlobBytes = (blob: Blob): Promise<Uint8Array> => {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer().then((buf) => new Uint8Array(buf))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read blob"))
    reader.readAsArrayBuffer(blob)
  })
}

const blobToBase64 = async (blob: Blob): Promise<string> => {
  const bytes = await readBlobBytes(blob)
  const CHUNK_SIZE = 0x8000
  let binary = ""
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE))
  }
  return btoa(binary)
}

/**
 * Validate that the final URL returned by Bing Visual Search is a safe HTTPS
 * Bing image-search results URL.
 */
export const validateBingResultUrl = (rawUrl: string): string => {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new BingVisualSearchError(
      "UNEXPECTED_REDIRECT",
      `Invalid Bing redirect URL: ${rawUrl}`,
    )
  }

  if (parsed.protocol !== "https:") {
    throw new BingVisualSearchError(
      "UNEXPECTED_REDIRECT",
      `Unexpected protocol from Bing: ${parsed.protocol}`,
    )
  }

  if (parsed.hostname !== BING_SEARCH_HOST) {
    throw new BingVisualSearchError(
      "UNEXPECTED_REDIRECT",
      `Unexpected destination from Bing: ${parsed.origin}${parsed.pathname}`,
    )
  }

  const isImageResult =
    parsed.pathname.startsWith(BING_IMAGE_SEARCH_PATH) &&
    Boolean(parsed.searchParams.get("insightsToken"))
  // For strongly recognized landmarks/entities, Bing redirects directly to
  // /search?q=<name>&bcid=<id>&FORM=SBIHMP instead of /images/search.
  const isEntityResult =
    parsed.pathname.startsWith(BING_WEB_SEARCH_PATH) &&
    Boolean(parsed.searchParams.get("bcid"))

  if (!isImageResult && !isEntityResult) {
    throw new BingVisualSearchError(
      "UNEXPECTED_REDIRECT",
      `Bing redirect URL missing visual search token: ${parsed.origin}${parsed.pathname}`,
    )
  }

  return parsed.toString()
}

export const BingVisualSearchProvider: VisualSearchProvider = {
  id: "bingVisualSearch",

  async searchByBlob(blob: Blob): Promise<string> {
    if (!blob || blob.size === 0) {
      throw new BingVisualSearchError(
        "INVALID_INPUT",
        "Captured image region is empty.",
      )
    }

    const base64 = await blobToBase64(blob)
    const formData = new FormData()
    formData.append("imageBin", base64)

    const response = await fetch(BING_VISUAL_SEARCH_UPLOAD_URL, {
      method: "POST",
      body: formData,
      redirect: "follow",
    })

    // Cancel the redirected HTML body immediately once status and final URL
    // are available so we do not download redundant page markup before the
    // side panel/tab navigates.
    const status = response.status
    const ok = response.ok
    const finalUrl = response.url
    response.body?.cancel().catch(() => {})

    if (!ok) {
      throw new BingVisualSearchError(
        "HTTP_ERROR",
        `Bing Visual Search upload failed with HTTP ${status}.`,
        status,
      )
    }

    return validateBingResultUrl(finalUrl)
  },
}
