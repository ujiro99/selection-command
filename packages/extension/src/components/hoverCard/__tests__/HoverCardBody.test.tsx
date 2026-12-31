import { describe, it, expect, vi } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { HoverCardBody } from "../HoverCardBody"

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

  it("HCP-11: shows the content so far with the loading message under it", () => {
    render(
      <HoverCardBody state={{ status: "loading", content: <p>Bonjour</p> }} />,
    )
    const region = screen.getByRole("status")
    expect(region).toHaveTextContent("Bonjour")
    expect(screen.getByText("HoverCard_loading")).toBeInTheDocument()
    // Announced once, with the whole result.
    expect(region).toHaveAttribute("aria-busy", "true")
  })

  it("HCP-15: shows the download progress under the content so far", () => {
    render(
      <HoverCardBody
        state={{ status: "loading", progress: 0.5, content: <p>Bonjour</p> }}
      />,
    )
    expect(screen.getByRole("status")).toHaveTextContent("Bonjour")
    expect(screen.getByText("HoverCard_downloading")).toBeInTheDocument()
  })

  it("HCP-04: shows the message of the error", () => {
    render(
      <HoverCardBody state={{ status: "error", kind: "needsActivation" }} />,
    )
    expect(screen.getByText("HoverCard_needsActivation")).toBeInTheDocument()
  })

  it("HCP-05: makes the activation message the button to click", () => {
    const onActivate = vi.fn()
    render(
      <HoverCardBody
        state={{ status: "error", kind: "needsActivation" }}
        onActivate={onActivate}
      />,
    )
    fireEvent.click(
      screen.getByRole("button", { name: "HoverCard_needsActivation" }),
    )
    expect(onActivate).toHaveBeenCalledTimes(1)
  })

  it("HCP-07: tells the languages and what the download is", () => {
    render(
      <HoverCardBody
        state={{
          status: "error",
          kind: "needsActivation",
          sourceLanguage: "fr",
          targetLanguage: "ja",
        }}
        onActivate={vi.fn()}
      />,
    )
    // chrome.i18n.getUILanguage is mocked to return "en".
    expect(screen.getByText("French")).toBeInTheDocument()
    expect(screen.getByText("Japanese")).toBeInTheDocument()
    // The title, the pair and the button come before the note, so the
    // button is seen without scrolling.
    const order = [
      screen.getByText("HoverCard_languagePackTitle"),
      screen.getByText("French"),
      screen.getByRole("button", { name: "HoverCard_needsActivation" }),
      screen.getByText("HoverCard_languagePackNote"),
    ]
    order
      .slice(1)
      .forEach((el, i) =>
        expect(
          order[i].compareDocumentPosition(el) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy(),
      )
  })

  it("HCP-08: tells what the download is without the languages when they are unknown", () => {
    render(
      <HoverCardBody state={{ status: "error", kind: "needsActivation" }} />,
    )
    expect(screen.queryByText(/→/)).toBeNull()
    expect(screen.getByText("HoverCard_languagePackNote")).toBeInTheDocument()
  })

  it("HCP-09: names the language that is not supported", () => {
    render(
      <HoverCardBody
        state={{ status: "error", kind: "unsupported", sourceLanguage: "is" }}
      />,
    )
    expect(
      screen.getByText("HoverCard_unsupportedLanguage"),
    ).toBeInTheDocument()
    // chrome.i18n.getUILanguage is mocked to return "en".
    expect(chrome.i18n.getMessage).toHaveBeenCalledWith(
      "HoverCard_unsupportedLanguage",
      ["Icelandic"],
    )
  })

  it("HCP-10: says the language is not supported without its name", () => {
    render(<HoverCardBody state={{ status: "error", kind: "unsupported" }} />)
    expect(screen.getByText("HoverCard_unsupported")).toBeInTheDocument()
  })

  it("HCP-06: shows other errors as text even with onActivate", () => {
    render(
      <HoverCardBody
        state={{ status: "error", kind: "unsupported" }}
        onActivate={() => {}}
      />,
    )
    expect(screen.queryByRole("button")).toBeNull()
  })
})
