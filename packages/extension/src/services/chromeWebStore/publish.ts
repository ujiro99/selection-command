/**
 * Upload and publish flow on the Chrome Web Store API v2.
 * https://developer.chrome.com/docs/webstore/using-api
 */
import {
  ITEM_STATE,
  isUploadFailed,
  isUploadInProgress,
  isUploadSucceeded,
  type CwsClient,
  type FetchStatusResponse,
  type PublishOptions,
  type PublishResponse,
  type UploadResponse,
} from "./api"

export class CwsPublishError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CwsPublishError"
  }
}

/**
 * Compares Chrome extension versions ("1.6.0", "1.6.0.1").
 * Returns a negative number when a < b, 0 when equal, positive when a > b.
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** The highest crxVersion of a revision, or undefined. */
function revisionVersion(
  status: FetchStatusResponse["publishedItemRevisionStatus"],
): string | undefined {
  const versions = (status?.distributionChannels ?? [])
    .map((c) => c.crxVersion)
    .filter((v): v is string => !!v)
  return versions.sort(compareVersions).pop()
}

export type StoreSummary = {
  publishedVersion?: string
  publishedState?: string
  submittedVersion?: string
  submittedState?: string
}

export function summarizeStatus(status: FetchStatusResponse): StoreSummary {
  return {
    publishedVersion: revisionVersion(status.publishedItemRevisionStatus),
    publishedState: status.publishedItemRevisionStatus?.state,
    submittedVersion: revisionVersion(status.submittedItemRevisionStatus),
    submittedState: status.submittedItemRevisionStatus?.state,
  }
}

/**
 * Checks that the version can be uploaded, before building or uploading.
 * Throws a CwsPublishError with the reason when it cannot.
 */
export function assertCanUpload(
  status: FetchStatusResponse,
  localVersion: string,
): void {
  if (status.takenDown) {
    throw new CwsPublishError(
      "The item was taken down for a policy violation. See the developer dashboard.",
    )
  }
  const summary = summarizeStatus(status)
  if (summary.submittedState === ITEM_STATE.PENDING_REVIEW) {
    throw new CwsPublishError(
      `Version ${summary.submittedVersion ?? "(unknown)"} is pending review. ` +
        "Wait for the review, or cancel the submission in the developer dashboard.",
    )
  }
  // A rejected or cancelled submission does not block the same version, so
  // only the published one and an approved (staged) one are compared.
  const submittedBlocks =
    summary.submittedState === ITEM_STATE.STAGED ||
    summary.submittedState === ITEM_STATE.PUBLISHED_TO_TESTERS
  const versions = [
    summary.publishedVersion,
    submittedBlocks ? summary.submittedVersion : undefined,
  ]
  for (const version of versions) {
    if (version && compareVersions(localVersion, version) <= 0) {
      throw new CwsPublishError(
        `Version ${localVersion} must be higher than ${version} on the store. ` +
          "Bump the version in manifest.json and package.json.",
      )
    }
  }
}

export type PublishFlowOptions = {
  client: CwsClient
  zip: Uint8Array
  localVersion: string
  /** Upload only, without submitting for review. */
  uploadOnly?: boolean
  publishOptions?: PublishOptions
  log?: (message: string) => void
  /** Interval and limit of polling an async upload. */
  pollIntervalMs?: number
  pollTimeoutMs?: number
  sleep?: (ms: number) => Promise<void>
}

export type PublishFlowResult = {
  upload: UploadResponse
  publish?: PublishResponse
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

async function waitForUpload(
  client: CwsClient,
  intervalMs: number,
  timeoutMs: number,
  sleep: (ms: number) => Promise<void>,
  log: (message: string) => void,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await sleep(intervalMs)
    const status = await client.fetchStatus()
    const state = status.lastAsyncUploadState
    if (isUploadSucceeded(state)) return
    if (isUploadFailed(state)) {
      throw new CwsPublishError(
        "The upload failed. See the developer dashboard for the details.",
      )
    }
    log(`Upload is still being processed (${state ?? "unknown"})...`)
  }
  throw new CwsPublishError(
    `The upload did not finish in ${Math.round(timeoutMs / 1000)} seconds. ` +
      "Check the developer dashboard before running again.",
  )
}

/**
 * Checks the store status, uploads the ZIP, and submits it for review.
 * After approval, the item is published (or staged, with STAGED_PUBLISH).
 */
export async function uploadAndPublish({
  client,
  zip,
  localVersion,
  uploadOnly = false,
  publishOptions,
  log = () => {},
  pollIntervalMs = 3_000,
  pollTimeoutMs = 5 * 60_000,
  sleep = defaultSleep,
}: PublishFlowOptions): Promise<PublishFlowResult> {
  assertCanUpload(await client.fetchStatus(), localVersion)

  log(`Uploading version ${localVersion} (${zip.byteLength} bytes)...`)
  const upload = await client.upload(zip)
  if (isUploadInProgress(upload.uploadState)) {
    await waitForUpload(client, pollIntervalMs, pollTimeoutMs, sleep, log)
  } else if (!isUploadSucceeded(upload.uploadState)) {
    throw new CwsPublishError(
      `The upload failed (${upload.uploadState ?? "unknown state"}).`,
    )
  }
  if (upload.crxVersion && upload.crxVersion !== localVersion) {
    throw new CwsPublishError(
      `The uploaded package is version ${upload.crxVersion}, not ${localVersion}. ` +
        "It was not submitted for review.",
    )
  }
  log("Upload succeeded.")

  if (uploadOnly) {
    return { upload }
  }

  log("Submitting for review...")
  const publish = await client.publish(publishOptions)
  return { upload, publish }
}
