import { render, screen, fireEvent } from "@testing-library/react"
import { describe, it, expect, vi } from "vitest"
import { TableOfContents } from "../TableOfContents"

vi.mock("@/services/i18n", () => ({
  t: (key: string) => key,
}))

describe("TableOfContents", () => {
  it("TC-01: 正常系: 項目は type=button で、押すとその節の hash を渡す", () => {
    const onClick = vi.fn()
    render(<TableOfContents onClick={onClick} />)

    const button = screen.getByText("Option_commands").closest("button")!
    expect(button).toHaveAttribute("type", "button")
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledWith("#commands")
  })
})
