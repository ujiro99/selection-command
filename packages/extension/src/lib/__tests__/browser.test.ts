import { describe, it, expect, vi, afterEach } from "vitest"
import {
  getBrowserBrands,
  isEdgeBrowser,
  isOperaBrowser,
  getExtensionShortcutsUrl,
} from "@/lib/browser"

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("getBrowserBrands", () => {
  it("BB-01: 正常系: returns the brands, or an empty array when unavailable", () => {
    const brands = [{ brand: "Chromium", version: "143" }]
    vi.stubGlobal("navigator", { userAgentData: { brands } })
    expect(getBrowserBrands()).toEqual(brands)

    vi.stubGlobal("navigator", {})
    expect(getBrowserBrands()).toEqual([])
  })
})

describe("isEdgeBrowser / getExtensionShortcutsUrl", () => {
  it("EB-01: 正常系: detects Edge from userAgentData brands", () => {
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

  it("EB-02: 正常系: detects Edge from the user agent without userAgentData", () => {
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
    })
    expect(isEdgeBrowser()).toBe(true)
  })

  it("EB-03: 正常系: keeps chrome:// on other browsers", () => {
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

describe("isOperaBrowser", () => {
  it("OB-01: 正常系: detects Opera from userAgentData brands", () => {
    vi.stubGlobal("navigator", {
      userAgentData: {
        brands: [
          { brand: "Chromium", version: "140" },
          { brand: "Opera", version: "125" },
        ],
      },
    })
    expect(isOperaBrowser()).toBe(true)

    vi.stubGlobal("navigator", {
      userAgentData: { brands: [{ brand: "Google Chrome", version: "140" }] },
    })
    expect(isOperaBrowser()).toBe(false)
  })

  it("OB-02: 正常系: detects Opera from the user agent without userAgentData", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36 OPR/125.0.0.0",
    })
    expect(isOperaBrowser()).toBe(true)
  })
})
