import { render, screen, fireEvent } from "@testing-library/react"
import { describe, it, expect } from "vitest"
import { COLORS } from "@shared/branding"
import { themeContext, type ResolvedTheme } from "@/hooks/useTheme"
import { InputMenu } from "../InputPopup"

// Stroke colors of the brand mark at the head of the menu.
const markStrokes = (theme: ResolvedTheme) => {
  const { container } = render(
    <themeContext.Provider value={theme}>
      <InputMenu targetElm={null} />
    </themeContext.Provider>,
  )
  const mark = container.querySelector("svg[aria-hidden='true']")
  // No tile: the mark is drawn without a filled background.
  expect(mark?.querySelector("rect")).toBeNull()
  return Array.from(mark?.querySelectorAll("path") ?? []).map((p) =>
    p.getAttribute("stroke"),
  )
}

describe("InputMenu brand mark", () => {
  it("IM-09: draws the primary mark in the light theme", () => {
    expect(markStrokes("light")).toEqual([
      COLORS.graphite,
      COLORS.deepBlue,
      COLORS.graphite,
    ])
  })

  it("IM-10: draws the reverse mark in the dark theme", () => {
    expect(markStrokes("dark")).toEqual([
      COLORS.white,
      COLORS.softBlue,
      COLORS.white,
    ])
  })
})

describe("InputMenu file attach menu", () => {
  it("IM-01: enables the file attach menu by default", () => {
    render(<InputMenu targetElm={null} />)

    const trigger = screen
      .getByText("PageAction_InputMenu_fileAttach")
      .closest("button")
    expect(trigger).not.toBeDisabled()
  })

  it("IM-02: disables the file attach menu when fileAttachDisabled is true", () => {
    render(<InputMenu targetElm={null} fileAttachDisabled />)

    const trigger = screen
      .getByText("PageAction_InputMenu_fileAttach")
      .closest("button")
    expect(trigger).toBeDisabled()
  })

  it("IM-03: does not disable the insert-text menu when fileAttachDisabled is true", () => {
    render(<InputMenu targetElm={null} fileAttachDisabled />)

    const trigger = screen
      .getByText("PageAction_InputMenu_insertText")
      .closest("button")
    expect(trigger).not.toBeDisabled()
  })

  it("IM-04: opens the file attach submenu content on hover when enabled", () => {
    render(<InputMenu targetElm={null} />)

    const trigger = screen
      .getByText("PageAction_InputMenu_fileAttach")
      .closest("button")!
    fireEvent.mouseEnter(trigger)

    expect(
      screen.getByText("PageAction_InputMenu_pageHtml"),
    ).toBeInTheDocument()
  })

  it("IM-05: does not open the file attach submenu content on hover when disabled", () => {
    render(<InputMenu targetElm={null} fileAttachDisabled />)

    const trigger = screen
      .getByText("PageAction_InputMenu_fileAttach")
      .closest("button")!
    fireEvent.mouseEnter(trigger)

    expect(
      screen.queryByText("PageAction_InputMenu_pageHtml"),
    ).not.toBeInTheDocument()
  })

  it("IM-06: close the submenu content on hover to disabled trigger, while another menu is already open", () => {
    render(<InputMenu targetElm={null} fileAttachDisabled />)

    const insertTrigger = screen
      .getByText("PageAction_InputMenu_insertText")
      .closest("button")!
    const fileAttachTrigger = screen
      .getByText("PageAction_InputMenu_fileAttach")
      .closest("button")!

    // Open the insert-text menu first, as if the user hovered it.
    fireEvent.mouseEnter(insertTrigger)
    expect(
      screen.getByText("PageAction_InputMenu_selectedText"),
    ).toBeInTheDocument()

    // Radix's MenubarTrigger auto-switches the open menu on `pointerenter`
    // (not `mouseenter`) whenever another menu is already open, regardless
    // of the `disabled` prop. Firing it directly reproduces that path.
    fireEvent.pointerEnter(fileAttachTrigger)

    expect(
      screen.queryByText("PageAction_InputMenu_pageHtml"),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText("PageAction_InputMenu_selectedText"),
    ).not.toBeInTheDocument()
  })

  it("IM-07: uses the standard menu item spacing for user variables", () => {
    render(
      <InputMenu
        targetElm={null}
        hideFilePaste
        userVariables={[{ name: "Prompt", value: "" }]}
      />,
    )

    const trigger = screen
      .getByText("PageAction_InputMenu_insertText")
      .closest("button")!
    fireEvent.mouseEnter(trigger)

    expect(screen.getByRole("menuitem", { name: "Prompt" })).toHaveClass(
      "m-0.5",
      "px-2.5",
      "py-2",
    )
  })

  it("IM-08: inserts a user variable with one pair of placeholder brackets", () => {
    const target = document.createElement("textarea")
    document.body.appendChild(target)

    try {
      render(
        <InputMenu
          targetElm={target}
          hideFilePaste
          userVariables={[{ name: "test", value: "" }]}
        />,
      )

      const trigger = screen
        .getByText("PageAction_InputMenu_insertText")
        .closest("button")!
      fireEvent.mouseEnter(trigger)
      fireEvent.click(screen.getByRole("menuitem", { name: "test" }))

      expect(target).toHaveValue("{{test}}")
    } finally {
      target.remove()
    }
  })
})
