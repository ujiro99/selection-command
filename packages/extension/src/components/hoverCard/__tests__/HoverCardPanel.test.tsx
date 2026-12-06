import { describe, it, expect } from "vitest"
import { render, screen } from "@testing-library/react"
import { HoverCardBody } from "../HoverCardPanel"

describe("HoverCardBody", () => {
  it("HCP-01: announces the result in a live region", () => {
    render(
      <HoverCardBody state={{ status: "success", content: <p>Bonjour</p> }} />,
    )
    const region = screen.getByRole("status")
    expect(region).toHaveAttribute("aria-live", "polite")
    expect(region).toHaveTextContent("Bonjour")
  })

  it("HCP-02: announces a download once, not every percent", () => {
    render(<HoverCardBody state={{ status: "loading", progress: 0.42 }} />)
    // The percentage is shown but hidden from screen readers.
    expect(screen.getByText("HoverCard_downloading")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(screen.getByText("HoverCard_loading")).toHaveClass("sr-only")
  })

  it("HCP-03: shows the loading message without progress", () => {
    render(<HoverCardBody state={{ status: "loading" }} />)
    expect(screen.getByText("HoverCard_loading")).not.toHaveClass("sr-only")
  })

  it("HCP-04: shows the message of the error", () => {
    render(
      <HoverCardBody state={{ status: "error", kind: "needsActivation" }} />,
    )
    expect(screen.getByText("HoverCard_needsActivation")).toBeInTheDocument()
  })
})
