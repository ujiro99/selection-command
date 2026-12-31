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
} from "./api"

/** Interval and limit of polling an async upload. */
const POLL_INTERVAL_MS = 3_000
const POLL_TIMEOUT_MS = 5 * 60_000

/**
 * How many polls a result equal to the one before the upload is distrusted
 * (30 seconds). See waitForAsyncUpload().
 */
const STALE_RESULT_POLLS = 10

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

type StoreSummary = {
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
 * Throws an error with the reason when it cannot.
 */
export function assertCanUpload(
  status: FetchStatusResponse,
  localVersion: string,
): void {
  if (status.takenDown) {
    throw new Error(
      "The item was taken down for a policy violation. See the developer dashboard.",
    )
  }
  const summary = summarizeStatus(status)
  if (summary.submittedState === ITEM_STATE.PENDING_REVIEW) {
    throw new Error(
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
      throw new Error(
        `Version ${localVersion} must be higher than ${version} on the store. ` +
          "Bump the version in manifest.json and package.json.",
      )
    }
  }
}

/**
 * Polls fetchStatus until the async upload ends, and returns its final state.
 *
 * lastAsyncUploadState keeps the result of the last async upload for 24 hours
 * and has no timestamp, so right after an upload it may still be the result of
 * an earlier one. A result equal to previousState is therefore trusted only
 * after another state was seen, or after STALE_RESULT_POLLS.
 */
async function waitForAsyncUpload(
  client: CwsClient,
  previousState: string | undefined,
  log: (message: string) => void,
  sleep: (ms: number) => Promise<void>,
): Promise<string> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  let maybeStale = previousState != null
  for (let polls = 1; Date.now() < deadline; polls++) {
    log("Upload is still being processed...")
    await sleep(POLL_INTERVAL_MS)
    const state = normalizeUploadState(
      (await client.fetchStatus()).lastAsyncUploadState,
    )
    if (state !== previousState || polls >= STALE_RESULT_POLLS) {
      maybeStale = false
    }
    // An unset or NOT_FOUND state means that the store has not registered the
    // upload yet, so it keeps polling.
    const ended =
      state === UPLOAD_STATE.SUCCEEDED || state === UPLOAD_STATE.FAILED
    if (ended && !maybeStale) return state
  }
  throw new Error(
    `The upload did not finish in ${Math.round(POLL_TIMEOUT_MS / 1000)} seconds. ` +
      "Check the developer dashboard before running again.",
  )
}

type PublishFlowOptions = {
  client: CwsClient
  zip: Uint8Array
  localVersion: string
  /** Upload only, without submitting for review. */
  uploadOnly?: boolean
  publishOptions?: PublishOptions
  log?: (message: string) => void
  sleep?: (ms: number) => Promise<void>
}

/**
 * Checks the store status, uploads the ZIP, and submits it for review.
 * After approval, the item is published (or staged, with STAGED_PUBLISH).
 * Returns the publish response, or undefined with uploadOnly.
 */
export async function uploadAndPublish({
  client,
  zip,
  localVersion,
  uploadOnly = false,
  publishOptions,
  log = () => {},
  sleep = defaultSleep,
}: PublishFlowOptions): Promise<PublishResponse | undefined> {
  // Checked again here, even when the caller checked before a build: the
  // store may have changed while the build and the confirmation ran.
  const statusBefore = await client.fetchStatus()
  assertCanUpload(statusBefore, localVersion)

  log(`Uploading version ${localVersion} (${zip.byteLength} bytes)...`)
  const upload = await client.upload(zip)

  let state = normalizeUploadState(upload.uploadState)
  if (state === UPLOAD_STATE.IN_PROGRESS) {
    state = await waitForAsyncUpload(
      client,
      normalizeUploadState(statusBefore.lastAsyncUploadState),
      log,
      sleep,
    )
  }
  if (state !== UPLOAD_STATE.SUCCEEDED) {
    throw new Error(
      `The upload failed (${state ?? "unknown state"}). See the developer dashboard for the details.`,
    )
  }
  if (upload.crxVersion && upload.crxVersion !== localVersion) {
    throw new Error(
      `The uploaded package is version ${upload.crxVersion}, not ${localVersion}. ` +
        "It was not submitted for review.",
    )
  }
  log("Upload succeeded.")

  if (uploadOnly) {
    return undefined
  }

  log("Submitting for review...")
  return client.publish(publishOptions)
}
