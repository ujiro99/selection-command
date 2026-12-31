import { describe, it, expect, vi, afterEach } from "vitest"
import {
  YandexImagesProvider,
  YandexImagesError,
  buildYandexResultUrl,
  YANDEX_IMAGES_UPLOAD_URL,
} from "../providers/yandexImages"
import {
  BingVisualSearchProvider,
  BingVisualSearchError,
  validateBingResultUrl,
  BING_VISUAL_SEARCH_UPLOAD_URL,
} from "../providers/bingVisualSearch"
import { VISUAL_SEARCH_PROVIDER_IDS } from "../providerIds"

describe("visualSearch providers (Yandex & Bing)", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("keeps googleLens as the default first provider and excludes TinEye", () => {
    expect(VISUAL_SEARCH_PROVIDER_IDS[0]).toBe("googleLens")
    expect(VISUAL_SEARCH_PROVIDER_IDS).toContain("yandexImages")
    expect(VISUAL_SEARCH_PROVIDER_IDS).toContain("bingVisualSearch")
    expect(VISUAL_SEARCH_PROVIDER_IDS).not.toContain("tineye")
  })

  describe("YandexImagesProvider", () => {
    it("uploads raw image blob and builds validated search URL", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          cbir_id: "12345/abcdef",
          sizes: {
            orig: {
              path: "https://avatars.mds.yandex.net/get-images-cbir/12345/abcdef/orig",
            },
          },
        }),
      } as Response)

      const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })
      const url = await YandexImagesProvider.searchByBlob(blob)

      expect(fetchSpy).toHaveBeenCalledWith(
        YANDEX_IMAGES_UPLOAD_URL,
        expect.objectContaining({
          method: "POST",
          body: blob,
          headers: { "Content-Type": "image/png" },
        }),
      )
      const parsed = new URL(url)
      expect(parsed.origin).toBe("https://yandex.com")
      expect(parsed.pathname).toBe("/images/search")
      expect(parsed.searchParams.get("rpt")).toBe("imageview")
      expect(parsed.searchParams.get("cbir_id")).toBe("12345/abcdef")
    })

    it("rejects empty blobs, HTTP errors, and untrusted hosts", async () => {
      await expect(
        YandexImagesProvider.searchByBlob(new Blob([], { type: "image/png" })),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      const cancelMock = vi.fn().mockResolvedValue(undefined)
      vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: false,
        status: 500,
        body: { cancel: cancelMock },
      } as unknown as Response)
      await expect(
        YandexImagesProvider.searchByBlob(
          new Blob([new Uint8Array([1])], { type: "image/png" }),
        ),
      ).rejects.toMatchObject({ code: "HTTP_ERROR", status: 500 })
      expect(cancelMock).toHaveBeenCalledTimes(1)

      expect(() =>
        buildYandexResultUrl({
          cbir_id: "1/2",
          sizes: { orig: { path: "https://evil.example/img.png" } },
        }),
      ).toThrow(YandexImagesError)
    })
  })

  describe("BingVisualSearchProvider", () => {
    it("uploads base64 imageBin, cancels body, and validates redirect URL", async () => {
      const cancelMock = vi.fn().mockResolvedValue(undefined)
      const finalUrl =
        "https://www.bing.com/images/search?view=detailV2&insightsToken=bcid_abc123&FORM=SBIHMP"
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        status: 200,
        url: finalUrl,
        body: { cancel: cancelMock },
      } as unknown as Response)

      const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })
      const url = await BingVisualSearchProvider.searchByBlob(blob)

      expect(fetchSpy).toHaveBeenCalledWith(
        BING_VISUAL_SEARCH_UPLOAD_URL,
        expect.objectContaining({
          method: "POST",
          redirect: "follow",
        }),
      )
      const body = fetchSpy.mock.calls[0][1]?.body as FormData
      expect(body.get("imageBin")).toBe(btoa("\x01\x02\x03"))
      expect(cancelMock).toHaveBeenCalledTimes(1)
      expect(url).toBe(finalUrl)
    })

    it("accepts recognized entity /search?bcid= redirects from real photographs", () => {
      const entityUrl =
        "https://www.bing.com/search?q=Quiraing%20Isle%20Of%20Skye&bcid=S1AfuEeNrccKGqouVRqQY.gJNjYVG-9iLFg&FORM=SBIHMP&fq=1&hq=1"
      expect(validateBingResultUrl(entityUrl)).toBe(entityUrl)
    })

    it("rejects empty blobs, missing tokens, and untrusted hosts", async () => {
      await expect(
        BingVisualSearchProvider.searchByBlob(
          new Blob([], { type: "image/png" }),
        ),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      expect(() =>
        validateBingResultUrl("https://www.bing.com/images/search?view=detailV2"),
      ).toThrow(BingVisualSearchError)
      expect(() =>
        validateBingResultUrl(
          "https://evil.example/images/search?insightsToken=bcid_x",
        ),
      ).toThrow(BingVisualSearchError)
    })
  })
})
