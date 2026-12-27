/**
 * Upload and publish flow on the Chrome Web Store API v2.
 * https://developer.chrome.com/docs/webstore/using-api
 */
import { sleep as defaultSleep } from "@shared"
import {
  ITEM_STATE,
  normalizeUploadState,
  UPLOAD_STATE,
  type CwsClient,
  type FetchStatusResponse,
  type ItemRevisionStatus,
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
  status: ItemRevisionStatus | undefined,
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
  // Checked again here, even when the caller checked before a build: the
  // store may have changed while the build and the confirmation ran.
  assertCanUpload(await client.fetchStatus(), localVersion)

  log(`Uploading version ${localVersion} (${zip.byteLength} bytes)...`)
  const upload = await client.upload(zip)

  // An async upload is polled through fetchStatus until it ends.
  let state = normalizeUploadState(upload.uploadState)
  const deadline = Date.now() + pollTimeoutMs
  while (state === UPLOAD_STATE.IN_PROGRESS) {
    if (Date.now() >= deadline) {
      throw new CwsPublishError(
        `The upload did not finish in ${Math.round(pollTimeoutMs / 1000)} seconds. ` +
          "Check the developer dashboard before running again.",
      )
    }
    log("Upload is still being processed...")
    await sleep(pollIntervalMs)
    // lastAsyncUploadState may lag behind the upload, so an unset state
    // keeps polling.
    state =
      normalizeUploadState((await client.fetchStatus()).lastAsyncUploadState) ??
      UPLOAD_STATE.IN_PROGRESS
  }
  if (state !== UPLOAD_STATE.SUCCEEDED) {
    throw new CwsPublishError(
      `The upload failed (${state ?? "unknown state"}). See the developer dashboard for the details.`,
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
