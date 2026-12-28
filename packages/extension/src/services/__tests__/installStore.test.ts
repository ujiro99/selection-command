import { describe, it, expect, vi, afterEach } from "vitest"
import { CHROME_WEB_STORE_ID } from "@shared"

const mockShared = vi.hoisted(() => ({ edgeId: null as string | null }))

vi.mock("@shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared")>()
  return {
    ...actual,
    get EDGE_ADDONS_ID() {
      return mockShared.edgeId
    },
  }
})

import { getStoreUrls, __test } from "@/services/installStore"

const { getInstallStore } = __test

const EDGE_ID = "abcdefghijklmnopabcdefghijklmnop"
const CWS_UPDATE_URL = "https://clients2.google.com/service/update2/crx"
const EDGE_UPDATE_URL = "https://edge.microsoft.com/extensionwebstorebase/v1/crx"

afterEach(() => {
  mockShared.edgeId = null
})

describe("getInstallStore", () => {
  it("IS-01: 正常系: detects the Chrome Web Store by its extension ID", () => {
    expect(getInstallStore(CHROME_WEB_STORE_ID, () => undefined)).toBe(
      "cws",
    )
  })

  it("IS-02: 正常系: detects Edge Add-ons by its extension ID once it is set", () => {
    mockShared.edgeId = EDGE_ID
    expect(getInstallStore(EDGE_ID, () => undefined)).toBe("edge")
  })

  it("IS-03: 正常系: falls back to the update URL for an unknown ID", () => {
    expect(getInstallStore(EDGE_ID, () => EDGE_UPDATE_URL)).toBe("edge")
    expect(getInstallStore("other", () => CWS_UPDATE_URL)).toBe("cws")
  })

  it("IS-04: 異常系: returns unknown for unpacked or self-hosted builds", () => {
    expect(getInstallStore("other", () => undefined)).toBe("unknown")
    expect(getInstallStore("other", () => "https://example.com/crx")).toBe(
      "unknown",
    )
    expect(getInstallStore("other", () => "not a url")).toBe("unknown")
  })

  it("IS-05: 正常系: reads the update URL only when the ID is unknown", () => {
    const readUpdateUrl = vi.fn(() => EDGE_UPDATE_URL)
    expect(getInstallStore(CHROME_WEB_STORE_ID, readUpdateUrl)).toBe("cws")
    expect(readUpdateUrl).not.toHaveBeenCalled()
    expect(getInstallStore(undefined, readUpdateUrl)).toBe("edge")
    expect(readUpdateUrl).toHaveBeenCalledTimes(1)
  })
})

describe("getStoreUrls", () => {
  it("ISU-01: 正常系: links to the Chrome Web Store for CWS and unknown installs", () => {
    for (const store of ["cws", "unknown"] as const) {
      const urls = getStoreUrls(store)
      expect(urls.reviews).toContain("chromewebstore.google.com")
      expect(urls.reviews).toMatch(/\/reviews$/)
      expect(urls.support).toMatch(/\/support$/)
    }
  })

  it("ISU-02: 正常系: keeps the Chrome Web Store for Edge while the ID is unset", () => {
    expect(getStoreUrls("edge").reviews).toContain(
      "chromewebstore.google.com",
    )
  })

  it("ISU-03: 正常系: links to the Edge Add-ons listing once the ID is set", () => {
    mockShared.edgeId = EDGE_ID
    const listing = `https://microsoftedge.microsoft.com/addons/detail/${EDGE_ID}`
    expect(getStoreUrls("edge")).toEqual({
      reviews: listing,
      support: listing,
    })
  })
})
