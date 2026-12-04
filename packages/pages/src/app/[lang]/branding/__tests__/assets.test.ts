import { describe, expect, it } from "vitest"
import { ASSETS, DEFAULT_TUNING, MANIFEST_EXAMPLE, getAsset, svgOf } from "../assets"

describe("branding assets", () => {
  it("uses unique asset names and exports valid SVG at every requested size", () => {
    expect(new Set(ASSETS.map((asset) => asset.id)).size).toBe(ASSETS.length)
    for (const asset of ASSETS) {
      for (const size of asset.sizes) {
        const svg = svgOf(asset, size)
        const doc = new DOMParser().parseFromString(svg, "image/svg+xml")
        expect(doc.querySelector("parsererror")).toBeNull()
        expect(doc.documentElement.getAttribute("width")).toBe(String(size))
        expect(doc.documentElement.getAttribute("height")).toBe(String(size))
        expect(doc.documentElement.getAttribute("viewBox")).toBe(`0 0 ${asset.viewBox} ${asset.viewBox}`)
      }
    }
  })

  it("preserves transparent marks and store icon padding", () => {
    for (const id of ["mark-light", "mark-dark", "mark-mono"] as const) {
      const doc = new DOMParser().parseFromString(
        svgOf(getAsset(id)),
        "image/svg+xml",
      )
      expect(doc.documentElement.children.length).toBe(1)
      expect(doc.documentElement.firstElementChild?.getAttribute("fill")).toBe("none")
    }
    const doc = new DOMParser().parseFromString(
      svgOf(getAsset("app-icon")),
      "image/svg+xml",
    )
    const tile = doc.querySelector("rect")
    for (const [name, value] of Object.entries({
      x: "16",
      y: "16",
      width: "96",
      height: "96",
    })) {
      expect(tile?.getAttribute(name)).toBe(value)
    }
  })

  it("keeps the visible stroke width while scaling the mark for padding", () => {
    const tuned = { ...DEFAULT_TUNING, markStroke: 16, markPadding: 24 }
    const doc = new DOMParser().parseFromString(
      svgOf(getAsset("mark-light"), 128, tuned),
      "image/svg+xml",
    )
    const group = doc.documentElement.firstElementChild
    const scale = (64 - 24) / 47
    expect(Number(group?.getAttribute("stroke-width")) * scale).toBeCloseTo(16, 4)
    expect(group?.getAttribute("transform")).toMatch(/^translate\(9\.53\d* 9\.53\d*\) scale\(0\.85\d*\)$/)
    // Default tuning reproduces the original app icon geometry.
    expect(svgOf(getAsset("app-icon"))).toContain('transform="translate(22 22) scale(0.65625)"')
  })

  it("references only available PNG exports in the manifest example", () => {
    const names = ASSETS.flatMap((asset) => asset.sizes.map((size) => `icons/${asset.id}-${size}.png`))
    for (const name of [...Object.values(MANIFEST_EXAMPLE.icons), ...Object.values(MANIFEST_EXAMPLE.action.default_icon)]) {
      expect(names).toContain(name)
    }
  })
})
