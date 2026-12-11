import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import { LinkSelector } from "../LinkSelector"

type DetectResult = {
  showIndicator?: boolean
  inProgress?: boolean
  progress?: number
  mousePosition?: { x: number; y: number }
  detectDrag?: boolean
  preventLinkClick?: boolean
}

const mockDetect: { current: DetectResult } = { current: {} }

vi.mock("@/hooks/useDetectLinkCommand", () => ({
  useDetectLinkCommand: () => mockDetect.current,
}))

vi.mock("@/components/CircularProgress", () => ({
  CircularProgress: () => <div data-testid="circular-progress" />,
}))

vi.mock("@/components/LinkClickGuard", () => ({
  LinkClickGuard: ({ show }: { show: boolean }) => (
    <div data-testid="link-click-guard" data-show={String(show)} />
  ),
}))

const position = { x: 10, y: 20 }

describe("LinkSelector", () => {
  beforeEach(() => {
    mockDetect.current = {}
  })

  it("LS-01: renders nothing without a mouse position", () => {
    mockDetect.current = { inProgress: true, preventLinkClick: true }
    render(<LinkSelector />)
    expect(screen.queryByTestId("link-click-guard")).toBeNull()
    expect(screen.queryByTestId("circular-progress")).toBeNull()
  })

  it("LS-02: renders nothing before the indicator threshold", () => {
    mockDetect.current = {
      showIndicator: true,
      inProgress: false,
      preventLinkClick: false,
      mousePosition: position,
    }
    render(<LinkSelector />)
    expect(screen.queryByTestId("link-click-guard")).toBeNull()
    expect(screen.queryByTestId("circular-progress")).toBeNull()
  })

  it("LS-03: renders the indicator while in progress", () => {
    mockDetect.current = {
      showIndicator: true,
      inProgress: true,
      progress: 95,
      preventLinkClick: false,
      mousePosition: position,
    }
    render(<LinkSelector />)
    expect(screen.getByTestId("circular-progress")).toBeTruthy()
    expect(
      screen.getByTestId("link-click-guard").getAttribute("data-show"),
    ).toBe("false")
  })

  it("LS-04: renders the click guard without the indicator when the link click must be prevented", () => {
    mockDetect.current = {
      showIndicator: true,
      inProgress: false,
      preventLinkClick: true,
      mousePosition: position,
    }
    render(<LinkSelector />)
    expect(screen.queryByTestId("circular-progress")).toBeNull()
    expect(
      screen.getByTestId("link-click-guard").getAttribute("data-show"),
    ).toBe("true")
  })
})
