import { describe, expect, it } from "vitest"
import { ASSETS, MANIFEST_EXAMPLE, svgOf } from "../assets"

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
    for (const asset of ASSETS.slice(0, 3)) {
      expect(svgOf(asset)).not.toContain("<rect")
    }
    expect(svgOf(ASSETS[3])).toContain('x="16" y="16" width="96" height="96"')
  })

  it("references only available PNG exports in the manifest example", () => {
    const names = ASSETS.flatMap((asset) => asset.sizes.map((size) => `icons/${asset.id}-${size}.png`))
    for (const name of [...Object.values(MANIFEST_EXAMPLE.icons), ...Object.values(MANIFEST_EXAMPLE.action.default_icon)]) {
      expect(names).toContain(name)
    }
  })
})
