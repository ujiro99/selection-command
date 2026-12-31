import { render, screen } from "@testing-library/react"
import { describe, it, expect } from "vitest"
import { Button } from "../button"

describe("Button", () => {
  it("renders button with text", () => {
    render(<Button>Click me</Button>)
    expect(screen.getByRole("button")).toBeInTheDocument()
    expect(screen.getByText("Click me")).toBeInTheDocument()
  })

  it("can be disabled", () => {
    render(<Button disabled>Disabled button</Button>)
    expect(screen.getByRole("button")).toBeDisabled()
  })

  it("applies custom className", () => {
    render(<Button className="custom-class">Button</Button>)
    expect(screen.getByRole("button")).toHaveClass("custom-class")
  })

  it("BT-01: 正常系: type を指定しなければ type=button になる", () => {
    render(<Button>Button</Button>)
    expect(screen.getByRole("button")).toHaveAttribute("type", "button")
  })

  it("BT-02: 正常系: 指定した type はそのまま使う", () => {
    render(<Button type="submit">Submit</Button>)
    expect(screen.getByRole("button")).toHaveAttribute("type", "submit")
  })

  it("BT-03: 正常系: asChild では子の要素に type を足さない", () => {
    render(
      <Button asChild>
        <a href="https://example.com">Link</a>
      </Button>,
    )
    expect(screen.getByRole("link")).not.toHaveAttribute("type")
  })
})
