import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  GOOGLE_LENS_UPLOAD_URL,
  GoogleLensError,
  GoogleLensProvider,
  validateGoogleLensResultUrl,
} from "../providers/googleLens"
import {
  GOOGLE_LENS_DNR_RULE_ID,
  ensureGoogleLensDnrRule,
  isVisualSearchDnrRuleId,
  removeVisualSearchDnrRules,
} from "../dnr"
import { isVisualSearchProvider } from "../providerIds"

describe("visualSearch/providerIds", () => {
  it("recognizes googleLens and rejects unknown ids", () => {
    expect(isVisualSearchProvider("googleLens")).toBe(true)
    expect(isVisualSearchProvider("unknown")).toBe(false)
    expect(isVisualSearchProvider(null)).toBe(false)
  })
})

describe("visualSearch/dnr", () => {
  const updateSessionRules = vi.fn().mockResolvedValue(undefined)

  beforeEach(() => {
    updateSessionRules.mockClear()
    vi.stubGlobal("chrome", {
      declarativeNetRequest: {
        updateSessionRules,
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { REMOVE: "remove" },
        RequestMethod: { POST: "post" },
        ResourceType: {
          XMLHTTPREQUEST: "xmlhttprequest",
        },
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("uses a dedicated rule ID outside Content-Disposition [1, 2, 3]", () => {
    expect(isVisualSearchDnrRuleId(GOOGLE_LENS_DNR_RULE_ID)).toBe(true)
    expect(isVisualSearchDnrRuleId(1)).toBe(false)
    expect(isVisualSearchDnrRuleId(2)).toBe(false)
    expect(isVisualSearchDnrRuleId(3)).toBe(false)
  })

  it("installs a narrowly scoped Origin-removal rule for lens upload", async () => {
    await ensureGoogleLensDnrRule()
    expect(updateSessionRules).toHaveBeenCalledTimes(1)
    expect(updateSessionRules).toHaveBeenCalledWith({
      removeRuleIds: [GOOGLE_LENS_DNR_RULE_ID],
      addRules: [
        {
          id: GOOGLE_LENS_DNR_RULE_ID,
          priority: 1,
          action: {
            type: "modifyHeaders",
            requestHeaders: [{ header: "Origin", operation: "remove" }],
          },
          condition: {
            urlFilter: "||lens.google.com/v3/upload",
            requestMethods: ["post"],
            resourceTypes: ["xmlhttprequest"],
          },
        },
      ],
    })
  })

  it("removes only visual search rule IDs", async () => {
    await removeVisualSearchDnrRules()
    expect(updateSessionRules).toHaveBeenCalledWith({
      removeRuleIds: [GOOGLE_LENS_DNR_RULE_ID],
    })
  })
})

describe("visualSearch/providers/googleLens", () => {
  const updateSessionRules = vi.fn().mockResolvedValue(undefined)

  beforeEach(() => {
    updateSessionRules.mockClear()
    vi.stubGlobal("chrome", {
      declarativeNetRequest: {
        updateSessionRules,
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { REMOVE: "remove" },
        RequestMethod: { POST: "post" },
        ResourceType: {
          XMLHTTPREQUEST: "xmlhttprequest",
        },
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("accepts a valid Google Lens search result URL", () => {
    const url = "https://www.google.com/search?vsrid=abc&udm=26"
    expect(validateGoogleLensResultUrl(url)).toBe(url)
  })

  it("rejects /sorry CAPTCHA redirects with CAPTCHA_REQUIRED", () => {
    expect(() =>
      validateGoogleLensResultUrl("https://www.google.com/sorry/index?q=1"),
    ).toThrowError(GoogleLensError)
    try {
      validateGoogleLensResultUrl("https://www.google.com/sorry/index?q=1")
    } catch (e) {
      expect((e as GoogleLensError).code).toBe("CAPTCHA_REQUIRED")
    }
  })

  it("rejects non-Google or non-HTTPS redirects", () => {
    expect(() =>
      validateGoogleLensResultUrl("https://example.com/search?q=1"),
    ).toThrowError(GoogleLensError)
    expect(() =>
      validateGoogleLensResultUrl("http://www.google.com/search?q=1"),
    ).toThrowError(GoogleLensError)
  })

  it("rejects an empty blob without touching the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    await expect(
      GoogleLensProvider.searchByBlob(new Blob([], { type: "image/png" })),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("uploads encoded_image, cancels unused response body, and returns validated result URL", async () => {
    const resultUrl = "https://www.google.com/search?vsrid=xyz&udm=26"
    const cancelMock = vi.fn().mockResolvedValue(undefined)
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      url: resultUrl,
      body: { cancel: cancelMock },
    } as unknown as Response)

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: "image/png",
    })
    const url = await GoogleLensProvider.searchByBlob(blob)

    expect(url).toBe(resultUrl)
    expect(cancelMock).toHaveBeenCalledTimes(1)
    expect(updateSessionRules).toHaveBeenCalledTimes(1)
    expect(fetchSpy).toHaveBeenCalledWith(
      GOOGLE_LENS_UPLOAD_URL,
      expect.objectContaining({
        method: "POST",
        redirect: "follow",
        body: expect.any(FormData),
      }),
    )
    const sentBody = fetchSpy.mock.calls[0][1]?.body as FormData
    expect(sentBody.get("encoded_image")).toBeInstanceOf(Blob)
  })

  it("throws HTTP_ERROR on non-OK response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 403,
      url: GOOGLE_LENS_UPLOAD_URL,
    } as Response)

    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })
    await expect(GoogleLensProvider.searchByBlob(blob)).rejects.toMatchObject({
      code: "HTTP_ERROR",
      status: 403,
    })
  })
})
