import type { VisualSearchProvider } from "../types"

export const YANDEX_IMAGES_UPLOAD_URL =
  "https://yandex.com/images-apphost/image-download?cbird=111&images_avatars_size=preview&images_avatars_namespace=images-cbir"

const YANDEX_SEARCH_BASE = "https://yandex.com/images/search"
const YANDEX_AVATAR_HOST_SUFFIX = ".yandex.net"

export type YandexImagesErrorCode =
  | "INVALID_INPUT"
  | "HTTP_ERROR"
  | "INVALID_RESPONSE"

export class YandexImagesError extends Error {
  readonly code: YandexImagesErrorCode
  readonly status?: number

  constructor(code: YandexImagesErrorCode, message: string, status?: number) {
    super(message)
    this.name = "YandexImagesError"
    this.code = code
    this.status = status
  }
}

type YandexUploadResponse = {
  cbir_id?: unknown
  sizes?: {
    orig?: {
      path?: unknown
    }
  }
}

/**
 * Validate the JSON payload returned by Yandex Images upload and construct a
 * safe https://yandex.com/images/search result URL.
 */
export const buildYandexResultUrl = (payload: YandexUploadResponse): string => {
  const cbirId = typeof payload.cbir_id === "string" ? payload.cbir_id.trim() : ""
  const origPath =
    typeof payload.sizes?.orig?.path === "string"
      ? payload.sizes.orig.path.trim()
      : ""

  if (!cbirId || !origPath) {
    throw new YandexImagesError(
      "INVALID_RESPONSE",
      "Yandex Images upload response is missing cbir_id or image URL.",
    )
  }

  let origUrl: URL
  try {
    origUrl = new URL(origPath)
  } catch {
    throw new YandexImagesError(
      "INVALID_RESPONSE",
      `Invalid Yandex image URL: ${origPath}`,
    )
  }

  if (
    origUrl.protocol !== "https:" ||
    !origUrl.hostname.endsWith(YANDEX_AVATAR_HOST_SUFFIX)
  ) {
    throw new YandexImagesError(
      "INVALID_RESPONSE",
      `Unexpected Yandex image host: ${origUrl.origin}`,
    )
  }

  const resultUrl = new URL(YANDEX_SEARCH_BASE)
  resultUrl.searchParams.set("rpt", "imageview")
  resultUrl.searchParams.set("url", origUrl.toString())
  resultUrl.searchParams.set("cbir_id", cbirId)
  return resultUrl.toString()
}

export const YandexImagesProvider: VisualSearchProvider = {
  id: "yandexImages",

  async searchByBlob(blob: Blob): Promise<string> {
    if (!blob || blob.size === 0) {
      throw new YandexImagesError(
        "INVALID_INPUT",
        "Captured image region is empty.",
      )
    }

    const response = await fetch(YANDEX_IMAGES_UPLOAD_URL, {
      method: "POST",
      headers: {
        "Content-Type": blob.type || "image/png",
      },
      body: blob,
    })

    if (!response.ok) {
      response.body?.cancel().catch(() => {})
      throw new YandexImagesError(
        "HTTP_ERROR",
        `Yandex Images upload failed with HTTP ${response.status}.`,
        response.status,
      )
    }

    let payload: YandexUploadResponse
    try {
      payload = (await response.json()) as YandexUploadResponse
    } catch {
      throw new YandexImagesError(
        "INVALID_RESPONSE",
        "Yandex Images returned invalid JSON.",
      )
    }

    return buildYandexResultUrl(payload)
  },
}
