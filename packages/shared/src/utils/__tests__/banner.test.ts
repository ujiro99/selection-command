import { describe, it, expect } from "vitest"
import {
  isBannerImagePath,
  normalizeBanner,
  normalizeBannerConfig,
  pickBannerContent,
} from "../banner"

const en = {
  image: "/banners/en.png",
  url: "https://example.com/",
  alt: "English",
}

const validBanner = {
  id: "ph-launch",
  enabled: true,
  anchor: "#commands",
  content: { en },
}

describe("isBannerImagePath", () => {
  it.each(["/banners/a.png", "/banners/sub/a-b_c.v2.webp", "/a.png"])(
    "BAN-01: accepts a plain path %s",
    (path) => {
      expect(isBannerImagePath(path)).toBe(true)
    },
  )

  it.each([
    "https://evil.example.com/a.png",
    "//evil.example.com/a.png",
    "banners/a.png",
    "/banners/../../a.png",
    "/banners/./a.png",
    "/banners//a.png",
    "/banners/a.png?x=1",
    "/banners/a.png#x",
    "/banners/a b.png",
    "/banners\\a.png",
    "data:image/png;base64,AAAA",
    "javascript:alert(1)",
    "",
    undefined,
    123,
  ])("BAN-02: rejects %s", (path) => {
    expect(isBannerImagePath(path)).toBe(false)
  })
})

describe("normalizeBanner", () => {
  it("BAN-10: fills defaults", () => {
    expect(normalizeBanner(validBanner)).toEqual({
      id: "ph-launch",
      enabled: true,
      anchor: "#commands",
      placement: "bottom",
      offset: { x: 0, y: 0 },
      width: 300,
      dismissible: true,
      content: { en },
    })
  })

  it("BAN-11: keeps valid optional fields", () => {
    const banner = normalizeBanner({
      ...validBanner,
      startAt: "2026-12-20T08:00:00Z",
      endAt: "2026-12-21T08:00:00Z",
      placement: "right-start",
      offset: { x: 10, y: -4 },
      width: 240,
      dismissible: false,
      minVersion: "1.6.0",
      maxVersion: "1.7.0",
    })
    expect(banner).toMatchObject({
      startAt: "2026-12-20T08:00:00Z",
      endAt: "2026-12-21T08:00:00Z",
      placement: "right-start",
      offset: { x: 10, y: -4 },
      width: 240,
      dismissible: false,
      minVersion: "1.6.0",
      maxVersion: "1.7.0",
    })
  })

  it("BAN-12: treats a missing enabled flag as disabled", () => {
    const { enabled: _, ...rest } = validBanner
    expect(normalizeBanner(rest)?.enabled).toBe(false)
  })

  it.each([
    ["no id", { ...validBanner, id: "" }],
    ["no anchor", { ...validBanner, anchor: undefined }],
    ["bad startAt", { ...validBanner, startAt: "soon" }],
    ["bad version", { ...validBanner, minVersion: "1.x" }],
    ["short version", { ...validBanner, maxVersion: "1.6" }],
    ["no en content", { ...validBanner, content: { ja: en } }],
    [
      "external image in en",
      {
        ...validBanner,
        content: { en: { ...en, image: "https://evil.example.com/a.png" } },
      },
    ],
    [
      "non-https url in en",
      { ...validBanner, content: { en: { ...en, url: "http://a.com/" } } },
    ],
    [
      "javascript url in en",
      {
        ...validBanner,
        content: { en: { ...en, url: "javascript:alert(1)" } },
      },
    ],
  ])("BAN-13: rejects a banner with %s", (_, raw) => {
    expect(normalizeBanner(raw)).toBeNull()
  })

  it("BAN-14: drops only the locale with invalid content", () => {
    const banner = normalizeBanner({
      ...validBanner,
      content: {
        en,
        ja: { ...en, imageDark: "https://evil.example.com/a.png" },
        fr: { ...en, image: "/banners/fr.png" },
      },
    })
    expect(Object.keys(banner?.content ?? {})).toEqual(["en", "fr"])
  })

  it("BAN-15: falls back on an unknown placement and bad offset", () => {
    const banner = normalizeBanner({
      ...validBanner,
      placement: "middle",
      offset: { x: "10", y: Infinity },
      width: -1,
    })
    expect(banner).toMatchObject({
      placement: "bottom",
      offset: { x: 0, y: 0 },
      width: 300,
    })
  })
})

describe("normalizeBanner placement", () => {
  it("BAN-16: accepts the cover placement", () => {
    expect(
      normalizeBanner({ ...validBanner, placement: "cover" }),
    ).toMatchObject({ placement: "cover" })
  })
})

describe("normalizeBannerConfig", () => {
  it("BAN-20: drops broken banners and keeps the rest", () => {
    const config = normalizeBannerConfig({
      banners: [validBanner, { id: "broken" }, null],
    })
    expect(config.banners.map((b) => b.id)).toEqual(["ph-launch"])
  })

  it.each([null, [], {}, { banners: "x" }])(
    "BAN-21: returns no banners for %s",
    (raw) => {
      expect(normalizeBannerConfig(raw)).toEqual({ banners: [] })
    },
  )
})

describe("pickBannerContent", () => {
  const ja = { ...en, alt: "Japanese" }
  const ptBR = { ...en, alt: "Portuguese (Brazil)" }
  const zhCN = { ...en, alt: "Chinese" }
  const banner = normalizeBanner({
    ...validBanner,
    content: { en, ja, "pt-BR": ptBR, zh_CN: zhCN },
  })!

  it.each([
    ["ja", "Japanese"],
    ["ja-JP", "Japanese"],
    ["pt-BR", "Portuguese (Brazil)"],
    ["pt-PT", "Portuguese (Brazil)"],
    ["zh-CN", "Chinese"],
    ["zh-TW", "Chinese"],
    ["de", "English"],
    ["", "English"],
  ])("BAN-30: picks the content for %s", (lang, alt) => {
    expect(pickBannerContent(banner, lang).alt).toBe(alt)
  })
})
