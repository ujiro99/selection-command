import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import messages from "../../../../public/_locales/en/messages.json"
import { DeveloperSupport } from "../DeveloperSupport"

describe("DeveloperSupport", () => {
  beforeEach(() => {
    vi.stubGlobal("chrome", {
      i18n: {
        getMessage: (key: keyof typeof messages) =>
          messages[key]?.message ?? "",
      },
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("DSU-01: links to the Chrome Web Store reviews tab with a short label", () => {
    render(<DeveloperSupport />)

    const link = screen.getByRole<HTMLAnchorElement>("link", {
      name: "Review on Store",
    })
    const url = new URL(link.href)
    expect(url.origin).toBe("https://chromewebstore.google.com")
    expect(url.pathname).toBe(
      "/detail/nlnhbibaommoelemmdfnkjkgoppkohje/reviews",
    )
    expect(url.searchParams.get("utm_campaign")).toBe("developer-support")
  })

  it("DSU-02: opens the GitHub repository in a new tab", () => {
    render(<DeveloperSupport />)

    const link = screen.getByRole<HTMLAnchorElement>("link", {
      name: "Star on GitHub",
    })
    expect(link.href).toBe("https://github.com/ujiro99/selection-command")
    expect(link.target).toBe("_blank")
    expect(link.relList.contains("noopener")).toBe(true)
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true")
  })
})
