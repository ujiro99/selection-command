import { ensureGoogleLensDnrRule } from "../dnr"
import type { VisualSearchProvider } from "../types"

export const GOOGLE_LENS_UPLOAD_URL = "https://lens.google.com/v3/upload"

const GOOGLE_SEARCH_HOST = "www.google.com"
const GOOGLE_SEARCH_PATH = "/search"
const GOOGLE_SORRY_PATH_PREFIX = "/sorry"

export type GoogleLensErrorCode =
  | "INVALID_INPUT"
  | "HTTP_ERROR"
  | "CAPTCHA_REQUIRED"
  | "UNEXPECTED_REDIRECT"

export class GoogleLensError extends Error {
  readonly code: GoogleLensErrorCode
  readonly status?: number

  constructor(code: GoogleLensErrorCode, message: string, status?: number) {
    super(message)
    this.name = "GoogleLensError"
    this.code = code
    this.status = status
  }
}

/**
 * Validate that the final URL returned by Google Lens is a safe Google search
 * result URL and not an error/CAPTCHA redirect.
 */
export const validateGoogleLensResultUrl = (rawUrl: string): string => {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new GoogleLensError(
      "UNEXPECTED_REDIRECT",
      `Invalid Google Lens redirect URL: ${rawUrl}`,
    )
  }

  if (parsed.protocol !== "https:") {
    throw new GoogleLensError(
      "UNEXPECTED_REDIRECT",
      `Unexpected protocol from Google Lens: ${parsed.protocol}`,
    )
  }

  if (parsed.pathname.startsWith(GOOGLE_SORRY_PATH_PREFIX)) {
    throw new GoogleLensError(
      "CAPTCHA_REQUIRED",
      "Google returned a verification challenge (/sorry).",
    )
  }

  if (
    parsed.hostname !== GOOGLE_SEARCH_HOST ||
    !parsed.pathname.startsWith(GOOGLE_SEARCH_PATH)
  ) {
    throw new GoogleLensError(
      "UNEXPECTED_REDIRECT",
      `Unexpected destination from Google Lens: ${parsed.origin}${parsed.pathname}`,
    )
  }

  return parsed.toString()
}

export const GoogleLensProvider: VisualSearchProvider = {
  id: "googleLens",

  async searchByBlob(blob: Blob): Promise<string> {
    if (!blob || blob.size === 0) {
      throw new GoogleLensError(
        "INVALID_INPUT",
        "Captured image region is empty.",
      )
    }

    await ensureGoogleLensDnrRule()

    const formData = new FormData()
    formData.append("encoded_image", blob, "region.png")

    const response = await fetch(GOOGLE_LENS_UPLOAD_URL, {
      method: "POST",
      body: formData,
      redirect: "follow",
    })

    // Cancel the redirected response body immediately once status and URL are
    // available so we do not download ~95 KB of HTML that the side panel/tab
    // will fetch itself during navigation.
    const status = response.status
    const ok = response.ok
    const finalUrl = response.url
    response.body?.cancel().catch(() => {})

    if (!ok) {
      throw new GoogleLensError(
        "HTTP_ERROR",
        `Google Lens upload failed with HTTP ${status}.`,
        status,
      )
    }

    return validateGoogleLensResultUrl(finalUrl)
  },
}
