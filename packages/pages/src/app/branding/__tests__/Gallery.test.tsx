import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Gallery } from "../Gallery"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("branding gallery", () => {
  it("BG-01: should render all export controls and switch the toolbar background", () => {
    render(<Gallery />)
    expect(screen.getAllByRole("button", { name: "SVG" })).toHaveLength(5)
    expect(screen.getAllByRole("button", { name: /^PNG/ })).toHaveLength(10)
    const toggle = screen.getByRole("checkbox", { name: "Dark background" })
    fireEvent.click(toggle)
    expect(toggle).toBeChecked()
    const toolbar = screen.getByText("16px").parentElement?.parentElement
    expect(toolbar).toHaveStyle({ background: "#35363A" })
  })

  it("BG-02: should report a PNG export failure and release the source URL", async () => {
    const revokeObjectURL = vi.fn()
    vi.stubGlobal(
      "URL",
      Object.assign(class extends URL {}, {
        createObjectURL: vi.fn(() => "blob:branding-test"),
        revokeObjectURL,
      }),
    )
    vi.stubGlobal(
      "Image",
      class {
        src = ""
        decode = vi.fn().mockResolvedValue(undefined)
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null)
    render(<Gallery />)
    const card = screen
      .getByRole("heading", { name: "Micro icon" })
      .closest("article")!
    fireEvent.click(within(card).getByRole("button", { name: "PNG 16 × 16" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Canvas is unavailable",
    )
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:branding-test")
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Export all" })).toBeEnabled(),
    )
  })
})
