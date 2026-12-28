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

import {
  getInstallStore,
  getStoreUrls,
  isEdgeBrowser,
  getExtensionShortcutsUrl,
  INSTALL_STORE,
} from "@/services/installStore"

const EDGE_ID = "abcdefghijklmnopabcdefghijklmnop"
const CWS_UPDATE_URL = "https://clients2.google.com/service/update2/crx"
const EDGE_UPDATE_URL = "https://edge.microsoft.com/extensionwebstorebase/v1/crx"

afterEach(() => {
  mockShared.edgeId = null
  vi.unstubAllGlobals()
})

describe("getInstallStore", () => {
  it("IS-01: detects the Chrome Web Store by its extension ID", () => {
    expect(getInstallStore(CHROME_WEB_STORE_ID, undefined)).toBe(
      INSTALL_STORE.CWS,
    )
  })

  it("IS-02: detects Edge Add-ons by its extension ID once it is set", () => {
    mockShared.edgeId = EDGE_ID
    expect(getInstallStore(EDGE_ID, undefined)).toBe(INSTALL_STORE.EDGE)
  })

  it("IS-03: falls back to the update URL for an unknown ID", () => {
    expect(getInstallStore(EDGE_ID, EDGE_UPDATE_URL)).toBe(INSTALL_STORE.EDGE)
    expect(getInstallStore("other", CWS_UPDATE_URL)).toBe(INSTALL_STORE.CWS)
  })

  it("IS-04: returns unknown for unpacked or self-hosted builds", () => {
    expect(getInstallStore("other", undefined)).toBe(INSTALL_STORE.UNKNOWN)
    expect(getInstallStore("other", "https://example.com/crx")).toBe(
      INSTALL_STORE.UNKNOWN,
    )
    expect(getInstallStore("other", "not a url")).toBe(INSTALL_STORE.UNKNOWN)
  })

  it("IS-05: an unset Edge ID never matches a missing extension ID", () => {
    expect(getInstallStore(undefined, undefined)).toBe(INSTALL_STORE.UNKNOWN)
  })
})

describe("getStoreUrls", () => {
  it("SU-01: links to the Chrome Web Store for CWS and unknown installs", () => {
    for (const store of [INSTALL_STORE.CWS, INSTALL_STORE.UNKNOWN]) {
      const urls = getStoreUrls(store)
      expect(urls.reviews).toContain("chromewebstore.google.com")
      expect(urls.reviews).toMatch(/\/reviews$/)
      expect(urls.support).toMatch(/\/support$/)
    }
  })

  it("SU-02: keeps the Chrome Web Store for Edge while the ID is unset", () => {
    expect(getStoreUrls(INSTALL_STORE.EDGE).reviews).toContain(
      "chromewebstore.google.com",
    )
  })

  it("SU-03: links to the Edge Add-ons listing once the ID is set", () => {
    mockShared.edgeId = EDGE_ID
    const listing = `https://microsoftedge.microsoft.com/addons/detail/${EDGE_ID}`
    expect(getStoreUrls(INSTALL_STORE.EDGE)).toEqual({
      reviews: listing,
      support: listing,
    })
  })
})

describe("isEdgeBrowser / getExtensionShortcutsUrl", () => {
  it("EB-01: detects Edge from userAgentData brands", () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        brands: [
          { brand: "Chromium", version: "143" },
          { brand: "Microsoft Edge", version: "143" },
        ],
      },
    })
    expect(isEdgeBrowser()).toBe(true)
    expect(getExtensionShortcutsUrl()).toBe("edge://extensions/shortcuts")
  })

  it("EB-02: detects Edge from the user agent without userAgentData", () => {
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
    })
    expect(isEdgeBrowser()).toBe(true)
  })

  it("EB-03: keeps chrome:// on other browsers", () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        brands: [
          { brand: "Chromium", version: "143" },
          { brand: "Google Chrome", version: "143" },
        ],
      },
      userAgent: "Mozilla/5.0 Chrome/143.0.0.0 Safari/537.36",
    })
    expect(isEdgeBrowser()).toBe(false)
    expect(getExtensionShortcutsUrl()).toBe("chrome://extensions/shortcuts")
  })
})
