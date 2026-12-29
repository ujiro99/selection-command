import { describe, it, expect, vi } from "vitest"
import type { CwsClient, FetchStatusResponse, ItemState } from "../api"
import {
  assertCanUpload,
  compareVersions,
  summarizeStatus,
  uploadAndPublish,
} from "../publish"

const published = (version: string): FetchStatusResponse => ({
  publishedItemRevisionStatus: {
    state: "PUBLISHED",
    distributionChannels: [{ crxVersion: version, deployPercentage: 100 }],
  },
})

const withSubmitted = (
  state: ItemState,
  version: string,
): FetchStatusResponse => ({
  ...published("1.5.1"),
  submittedItemRevisionStatus: {
    state,
    distributionChannels: [{ crxVersion: version }],
  },
})

const createClient = (overrides: Partial<CwsClient> = {}): CwsClient => ({
  fetchStatus: vi.fn(async () => published("1.5.1")),
  upload: vi.fn(async () => ({
    uploadState: "SUCCEEDED" as const,
    crxVersion: "1.6.0",
  })),
  publish: vi.fn(async () => ({ state: "PENDING_REVIEW" as const })),
  ...overrides,
})

const zip = new Uint8Array([1])
const noSleep = async () => {}

describe("compareVersions", () => {
  it.each([
    ["1.6.0", "1.5.1", 1],
    ["1.6.0", "1.6.0", 0],
    ["1.6", "1.6.0", 0],
    ["1.6.0", "1.6.0.1", -1],
    ["1.10.0", "1.9.9", 1],
  ])("%s vs %s", (a, b, sign) => {
    expect(Math.sign(compareVersions(a, b))).toBe(sign)
  })
})

describe("summarizeStatus", () => {
  it("picks the versions and states", () => {
    expect(summarizeStatus(withSubmitted("PENDING_REVIEW", "1.6.0"))).toEqual({
      publishedVersion: "1.5.1",
      publishedState: "PUBLISHED",
      submittedVersion: "1.6.0",
      submittedState: "PENDING_REVIEW",
    })
  })
})

describe("assertCanUpload", () => {
  it("accepts a higher version", () => {
    expect(() => assertCanUpload(published("1.5.1"), "1.6.0")).not.toThrow()
  })

  it.each(["1.6.0", "1.7.0"])(
    "rejects a version not higher than %s on the store",
    (storeVersion) => {
      expect(() => assertCanUpload(published(storeVersion), "1.6.0")).toThrow(
        /must be higher/,
      )
    },
  )

  it("rejects while a submission is pending review", () => {
    expect(() =>
      assertCanUpload(withSubmitted("PENDING_REVIEW", "1.5.2"), "1.6.0"),
    ).toThrow(/pending review/)
  })

  it("rejects a version not higher than a staged one", () => {
    expect(() =>
      assertCanUpload(withSubmitted("STAGED", "1.6.0"), "1.6.0"),
    ).toThrow(/must be higher/)
  })

  it("allows the version of a rejected submission again", () => {
    expect(() =>
      assertCanUpload(withSubmitted("REJECTED", "1.6.0"), "1.6.0"),
    ).not.toThrow()
  })

  it("rejects a taken down item", () => {
    expect(() =>
      assertCanUpload({ ...published("1.5.1"), takenDown: true }, "1.6.0"),
    ).toThrow(/taken down/)
  })
})

describe("uploadAndPublish", () => {
  it("uploads and submits for review", async () => {
    const client = createClient()

    const result = await uploadAndPublish({
      client,
      zip,
      localVersion: "1.6.0",
      publishOptions: { publishType: "STAGED_PUBLISH" },
    })

    expect(client.upload).toHaveBeenCalledWith(zip)
    expect(client.publish).toHaveBeenCalledWith({
      publishType: "STAGED_PUBLISH",
    })
    expect(result?.state).toBe("PENDING_REVIEW")
  })

  it("does not submit with uploadOnly", async () => {
    const client = createClient()

    const result = await uploadAndPublish({
      client,
      zip,
      localVersion: "1.6.0",
      uploadOnly: true,
    })

    expect(client.publish).not.toHaveBeenCalled()
    expect(result).toBeUndefined()
  })

  it("does not upload when the version is not higher", async () => {
    const client = createClient({
      fetchStatus: vi.fn(async () => published("1.6.0")),
    })

    await expect(
      uploadAndPublish({ client, zip, localVersion: "1.6.0" }),
    ).rejects.toThrow(/must be higher/)
    expect(client.upload).not.toHaveBeenCalled()
  })

  it("waits for an async upload before submitting", async () => {
    const fetchStatus = vi
      .fn()
      .mockResolvedValueOnce(published("1.5.1"))
      .mockResolvedValueOnce({ lastAsyncUploadState: "IN_PROGRESS" })
      .mockResolvedValueOnce({ lastAsyncUploadState: "SUCCEEDED" })
    const client = createClient({
      fetchStatus,
      upload: vi.fn(async () => ({ uploadState: "IN_PROGRESS" as const })),
    })

    await uploadAndPublish({
      client,
      zip,
      localVersion: "1.6.0",
      sleep: noSleep,
    })

    expect(fetchStatus).toHaveBeenCalledTimes(3)
    expect(client.publish).toHaveBeenCalled()
  })

  it.each([undefined, "NOT_FOUND", "UPLOAD_STATE_UNSPECIFIED"])(
    "keeps waiting while the store has not registered the upload (%s)",
    async (lastAsyncUploadState) => {
      const fetchStatus = vi
        .fn()
        .mockResolvedValueOnce({ ...published("1.5.1"), lastAsyncUploadState })
        .mockResolvedValueOnce({ lastAsyncUploadState })
        .mockResolvedValueOnce({ lastAsyncUploadState: "SUCCEEDED" })
      const client = createClient({
        fetchStatus,
        upload: vi.fn(async () => ({ uploadState: "IN_PROGRESS" as const })),
      })

      await uploadAndPublish({
        client,
        zip,
        localVersion: "1.6.0",
        sleep: noSleep,
      })

      expect(fetchStatus).toHaveBeenCalledTimes(3)
      expect(client.publish).toHaveBeenCalledTimes(1)
    },
  )

  it("does not take the result of an earlier upload for this one", async () => {
    const client = createClient({
      fetchStatus: vi
        .fn()
        .mockResolvedValueOnce({
          ...published("1.5.1"),
          lastAsyncUploadState: "SUCCEEDED",
        })
        .mockResolvedValueOnce({ lastAsyncUploadState: "SUCCEEDED" })
        .mockResolvedValueOnce({ lastAsyncUploadState: "IN_PROGRESS" })
        .mockResolvedValueOnce({ lastAsyncUploadState: "FAILED" }),
      upload: vi.fn(async () => ({ uploadState: "IN_PROGRESS" as const })),
    })

    await expect(
      uploadAndPublish({ client, zip, localVersion: "1.6.0", sleep: noSleep }),
    ).rejects.toThrow(/upload failed/)
    expect(client.publish).not.toHaveBeenCalled()
  })

  it("accepts an unchanged result after waiting long enough", async () => {
    const fetchStatus = vi.fn(async () => ({
      ...published("1.5.1"),
      lastAsyncUploadState: "SUCCEEDED",
    }))
    const client = createClient({
      fetchStatus,
      upload: vi.fn(async () => ({ uploadState: "IN_PROGRESS" as const })),
    })

    await uploadAndPublish({
      client,
      zip,
      localVersion: "1.6.0",
      sleep: noSleep,
    })

    // Once before the upload, and 10 polls.
    expect(fetchStatus).toHaveBeenCalledTimes(11)
    expect(client.publish).toHaveBeenCalledTimes(1)
  })

  it("stops when the async upload fails", async () => {
    const client = createClient({
      fetchStatus: vi
        .fn()
        .mockResolvedValueOnce(published("1.5.1"))
        .mockResolvedValueOnce({ lastAsyncUploadState: "FAILED" }),
      upload: vi.fn(async () => ({ uploadState: "IN_PROGRESS" as const })),
    })

    await expect(
      uploadAndPublish({ client, zip, localVersion: "1.6.0", sleep: noSleep }),
    ).rejects.toThrow(/upload failed/)
    expect(client.publish).not.toHaveBeenCalled()
  })

  it("stops when the uploaded package has another version", async () => {
    const client = createClient({
      upload: vi.fn(async () => ({
        uploadState: "SUCCEEDED" as const,
        crxVersion: "1.5.9",
      })),
    })

    await expect(
      uploadAndPublish({ client, zip, localVersion: "1.6.0" }),
    ).rejects.toThrow(/version 1.5.9/)
    expect(client.publish).not.toHaveBeenCalled()
  })
})
