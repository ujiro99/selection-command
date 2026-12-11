import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { COLORS, getAsset } from "../../assets"
import { BrandMark } from "../BrandMark"
import { LOGO_VARIANT_METRICS, Logo } from "../Logo"

afterEach(() => {
  cleanup()
})

// Stroke colors of the brand mark (the first svg).
const markStrokes = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll("svg")[0]!.querySelectorAll("path"),
  ).map((p) => p.getAttribute("stroke"))

// The pointer is the svg inside the "Command" box.
const pointerOf = (container: HTMLElement) =>
  container.querySelectorAll("svg")[1] as SVGElement

describe("BrandMark", () => {
  it("BM-01: renders an asset id as inline SVG with an accessible name", () => {
    const { container } = render(<BrandMark asset="toolbar-icon" size={18} />)
    const svg = container.querySelector("svg")
    expect(svg?.getAttribute("width")).toBe("18")
    expect(svg?.getAttribute("viewBox")).toBe("0 0 16 16")
    expect(screen.getByRole("img", { name: "Selection Command" })).toBe(svg)
  })

  it("BM-02: hides a decorative mark from assistive technology", () => {
    const { container } = render(
      <BrandMark asset={getAsset("app-icon")} size={36} decorative />,
    )
    const svg = container.querySelector("svg")
    expect(svg?.getAttribute("aria-hidden")).toBe("true")
    expect(svg?.getAttribute("role")).toBeNull()
  })

  it("BM-03: uses the given label as the accessible name", () => {
    render(<BrandMark asset="mark-light" size={36} label="Primary mark" />)
    expect(screen.getByRole("img", { name: "Primary mark" })).toBeTruthy()
  })
})

describe("Logo", () => {
  it("LG-01: contains the wordmark as readable text", () => {
    const { container } = render(<Logo />)
    expect(container.textContent).toBe("Selection Command")
  })

  it("LG-02: uses the primary mark and graphite text by default", () => {
    const { container } = render(<Logo />)
    expect(markStrokes(container)).toContain(COLORS.deepBlue)
    expect(markStrokes(container)).not.toContain(COLORS.white)
    expect(container.firstElementChild).toHaveStyle({ color: COLORS.graphite })
  })

  it("LG-03: uses the reverse mark and white text on dark backgrounds", () => {
    const { container } = render(<Logo onDark />)
    expect(markStrokes(container)).toContain(COLORS.softBlue)
    expect(markStrokes(container)).toContain(COLORS.white)
    expect(container.firstElementChild).toHaveStyle({ color: COLORS.white })
    expect(pointerOf(container).getAttribute("fill")).toBe(COLORS.graphite)
  })

  it("LG-04: appends Hub only when requested", () => {
    const { container } = render(<Logo hub />)
    expect(container.textContent).toBe("Selection Command Hub")
  })

  it("LG-07: leaves out the brand mark when mark is off", () => {
    const { container } = render(<Logo mark={false} />)
    expect(container.textContent).toBe("Selection Command")
    // Only the pointer svg remains.
    expect(container.querySelectorAll("svg")).toHaveLength(1)
  })

  it("LG-05: sizes the text and places the pointer per variant", () => {
    const { container } = render(<Logo variant="xl" />)
    const { fontSize, pointer } = LOGO_VARIANT_METRICS.xl
    expect(container.firstElementChild).toHaveStyle({
      fontSize: `${fontSize}px`,
    })
    expect(pointerOf(container)).toHaveStyle({
      top: pointer.top,
      right: pointer.right,
      width: pointer.size,
    })
  })

  it("LG-06: a custom font size keeps the variant's pointer and line height ratio", () => {
    const { container } = render(<Logo variant="2xl" fontSize={96} />)
    const metrics = LOGO_VARIANT_METRICS["2xl"]
    expect(container.firstElementChild).toHaveStyle({
      fontSize: "96px",
      lineHeight: String(metrics.lineHeight / metrics.fontSize),
    })
    expect(pointerOf(container)).toHaveStyle({ right: metrics.pointer.right })
  })
})
