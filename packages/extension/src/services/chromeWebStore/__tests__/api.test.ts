import { describe, it, expect, vi } from "vitest"
import {
  buildPublishBody,
  createCwsClient,
  CwsApiError,
  normalizeUploadState,
  PUBLISH_TYPE,
} from "../api"

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

const createClient = (fetchFn: typeof fetch) =>
  createCwsClient({
    accessToken: "token",
    publisherId: "pub",
    itemId: "item",
    fetchFn,
  })

describe("createCwsClient", () => {
  it("fetches the status with the bearer token", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ itemId: "item" }))
    const client = createClient(fetchFn as unknown as typeof fetch)

    const status = await client.fetchStatus()

    expect(status.itemId).toBe("item")
    expect(fetchFn).toHaveBeenCalledWith(
      "https://chromewebstore.googleapis.com/v2/publishers/pub/items/item:fetchStatus",
      expect.objectContaining({
        method: "GET",
        headers: { Authorization: "Bearer token" },
      }),
    )
  })

  it("uploads the ZIP as the raw body to the /upload/ URI", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ uploadState: "SUCCEEDED", crxVersion: "1.6.0" }),
    )
    const client = createClient(fetchFn as unknown as typeof fetch)
    const zip = new Uint8Array([1, 2, 3])

    const res = await client.upload(zip)

    expect(res.crxVersion).toBe("1.6.0")
    expect(fetchFn).toHaveBeenCalledWith(
      "https://chromewebstore.googleapis.com/upload/v2/publishers/pub/items/item:upload",
      expect.objectContaining({ method: "POST", body: zip }),
    )
  })

  it("sends the publish options as JSON", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ state: "PENDING_REVIEW" }))
    const client = createClient(fetchFn as unknown as typeof fetch)

    const res = await client.publish({ publishType: PUBLISH_TYPE.STAGED })

    expect(res.state).toBe("PENDING_REVIEW")
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe(
      "https://chromewebstore.googleapis.com/v2/publishers/pub/items/item:publish",
    )
    expect(JSON.parse(init.body as string)).toEqual({
      publishType: "STAGED_PUBLISH",
    })
  })

  it("throws CwsApiError with the response body on an HTTP error", async () => {
    const fetchFn = vi.fn(
      async () => new Response("bad version", { status: 400 }),
    )
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.fetchStatus()).rejects.toMatchObject({
      name: "CwsApiError",
      status: 400,
      body: "bad version",
    })
    await expect(client.fetchStatus()).rejects.toBeInstanceOf(CwsApiError)
  })
  it("throws CwsApiError when a success response is not JSON", async () => {
    const fetchFn = vi.fn(async () => new Response("<html>", { status: 200 }))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.upload(new Uint8Array([1]))).rejects.toThrow(
      /upload failed \(HTTP 200\): not JSON: <html>/,
    )
  })
})

describe("buildPublishBody", () => {
  it("is empty by default", () => {
    expect(buildPublishBody()).toEqual({})
  })

  it("puts the deploy percentage in deployInfos", () => {
    expect(
      buildPublishBody({
        publishType: PUBLISH_TYPE.DEFAULT,
        deployPercentage: 0,
        skipReview: true,
      }),
    ).toEqual({
      publishType: "DEFAULT_PUBLISH",
      deployInfos: [{ deployPercentage: 0 }],
      skipReview: true,
    })
  })
})

describe("normalizeUploadState", () => {
  it.each([
    ["IN_PROGRESS", "IN_PROGRESS"],
    ["UPLOAD_IN_PROGRESS", "IN_PROGRESS"],
    ["SUCCEEDED", "SUCCEEDED"],
    ["UPLOAD_STATE_UNSPECIFIED", "UPLOAD_STATE_UNSPECIFIED"],
    [undefined, undefined],
  ])("%s -> %s", (state, expected) => {
    expect(normalizeUploadState(state)).toBe(expected)
  })
})
