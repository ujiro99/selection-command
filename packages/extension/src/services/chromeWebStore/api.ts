/**
 * Minimal client of the Chrome Web Store API v2.
 * https://developer.chrome.com/docs/webstore/api/reference/rest
 *
 * Only uses fetch, so it runs on Node.js (scripts/publish-store.ts) and can be
 * tested with a mocked fetch.
 */

export const CWS_API_ORIGIN = "https://chromewebstore.googleapis.com"

/** Scope needed for upload and publish. */
export const CWS_SCOPE = "https://www.googleapis.com/auth/chromewebstore"

/** https://developer.chrome.com/docs/webstore/api/reference/rest/v2/UploadState */
export const UPLOAD_STATE = {
  UNSPECIFIED: "UPLOAD_STATE_UNSPECIFIED",
  SUCCEEDED: "SUCCEEDED",
  IN_PROGRESS: "IN_PROGRESS",
  FAILED: "FAILED",
  NOT_FOUND: "NOT_FOUND",
} as const
export type UploadState = (typeof UPLOAD_STATE)[keyof typeof UPLOAD_STATE]

/** https://developer.chrome.com/docs/webstore/api/reference/rest/v2/ItemState */
export const ITEM_STATE = {
  UNSPECIFIED: "ITEM_STATE_UNSPECIFIED",
  PENDING_REVIEW: "PENDING_REVIEW",
  STAGED: "STAGED",
  PUBLISHED: "PUBLISHED",
  PUBLISHED_TO_TESTERS: "PUBLISHED_TO_TESTERS",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const
export type ItemState = (typeof ITEM_STATE)[keyof typeof ITEM_STATE]

export const PUBLISH_TYPE = {
  /** Published immediately after the review is approved. */
  DEFAULT: "DEFAULT_PUBLISH",
  /** Staged after approval, and published from the dashboard later. */
  STAGED: "STAGED_PUBLISH",
} as const
export type PublishType = (typeof PUBLISH_TYPE)[keyof typeof PUBLISH_TYPE]

export type DistributionChannel = {
  deployPercentage?: number
  crxVersion?: string
}

export type ItemRevisionStatus = {
  state?: ItemState
  distributionChannels?: DistributionChannel[]
}

export type FetchStatusResponse = {
  name?: string
  itemId?: string
  publicKey?: string
  publishedItemRevisionStatus?: ItemRevisionStatus
  submittedItemRevisionStatus?: ItemRevisionStatus
  lastAsyncUploadState?: UploadState
  takenDown?: boolean
  warned?: boolean
}

export type UploadResponse = {
  name?: string
  itemId?: string
  crxVersion?: string
  uploadState?: UploadState
}

export type PublishOptions = {
  publishType?: PublishType
  /** Initial rollout percentage (0-100). Defaults to the dashboard value. */
  deployPercentage?: number
  /** Try to skip the review. The API returns an error if a review is needed. */
  skipReview?: boolean
}

export type PublishResponse = {
  name?: string
  itemId?: string
  state?: ItemState
}

export class CwsApiError extends Error {
  readonly status: number
  readonly body: string

  constructor(action: string, status: number, body: string) {
    super(`Chrome Web Store API ${action} failed (HTTP ${status}): ${body}`)
    this.name = "CwsApiError"
    this.status = status
    this.body = body
  }
}

export type CwsClientOptions = {
  accessToken: string
  publisherId: string
  itemId: string
  fetchFn?: typeof fetch
}

export type CwsClient = {
  fetchStatus(): Promise<FetchStatusResponse>
  upload(zip: Uint8Array): Promise<UploadResponse>
  publish(options?: PublishOptions): Promise<PublishResponse>
}

/**
 * Accepts both "IN_PROGRESS" and "UPLOAD_IN_PROGRESS", since the reference
 * pages spell the in-progress state in both ways.
 */
export function isUploadInProgress(state: string | undefined): boolean {
  return state === UPLOAD_STATE.IN_PROGRESS || state === "UPLOAD_IN_PROGRESS"
}

export function isUploadSucceeded(state: string | undefined): boolean {
  return state === UPLOAD_STATE.SUCCEEDED || state === "UPLOAD_SUCCEEDED"
}

export function isUploadFailed(state: string | undefined): boolean {
  return state === UPLOAD_STATE.FAILED || state === "UPLOAD_FAILED"
}

export function buildPublishBody(
  options: PublishOptions = {},
): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (options.publishType) {
    body.publishType = options.publishType
  }
  if (options.deployPercentage != null) {
    body.deployInfos = [{ deployPercentage: options.deployPercentage }]
  }
  if (options.skipReview) {
    body.skipReview = true
  }
  return body
}

export function createCwsClient({
  accessToken,
  publisherId,
  itemId,
  fetchFn = fetch,
}: CwsClientOptions): CwsClient {
  const itemPath = `publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}`
  const authHeader = { Authorization: `Bearer ${accessToken}` }

  const request = async <T>(
    action: string,
    url: string,
    init: { method: string; body?: BodyInit; headers?: Record<string, string> },
  ): Promise<T> => {
    const res = await fetchFn(url, {
      ...init,
      headers: { ...authHeader, ...init.headers },
    })
    const text = await res.text()
    if (!res.ok) {
      throw new CwsApiError(action, res.status, text)
    }
    return (text ? JSON.parse(text) : {}) as T
  }

  return {
    fetchStatus: () =>
      request<FetchStatusResponse>(
        "fetchStatus",
        `${CWS_API_ORIGIN}/v2/${itemPath}:fetchStatus`,
        { method: "GET" },
      ),
    // The upload URI needs the /upload/ prefix. The ZIP is sent as the raw
    // request body, without any other parameter.
    upload: (zip) =>
      request<UploadResponse>(
        "upload",
        `${CWS_API_ORIGIN}/upload/v2/${itemPath}:upload`,
        { method: "POST", body: zip as BodyInit },
      ),
    publish: (options) =>
      request<PublishResponse>(
        "publish",
        `${CWS_API_ORIGIN}/v2/${itemPath}:publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildPublishBody(options)),
        },
      ),
  }
}
