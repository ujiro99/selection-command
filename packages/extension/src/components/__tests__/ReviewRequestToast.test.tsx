import { describe, it, expect, vi, afterEach } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import { Toaster, toast } from "sonner"
import { COLORS } from "@shared/branding"
import { themeContext, type ResolvedTheme } from "@/hooks/useTheme"
import { showReviewRequestToast } from "../ReviewRequestToast"

// Hoisted with vi.mock, which runs before the module body.
// Hoisted with vi.mock, which runs before the module body.
const messages = vi.hoisted<Record<string, string>>(() => ({
  review_request_title: "ご利用いただき、ありがとうございます！",
}))

vi.mock("@/services/i18n", () => ({
  t: (key: string) => messages[key] ?? key,
}))

vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {},
  sendEvent: vi.fn(),
}))

afterEach(() => {
  act(() => toast.dismiss())
  cleanup()
})

const showToast = async (theme: ResolvedTheme) => {
  render(
    <themeContext.Provider value={theme}>
      <Toaster />
    </themeContext.Provider>,
  )
  act(() => showReviewRequestToast(vi.fn()))
  // The toast card: the title's parent.
  return (await screen.findByText(messages.review_request_title)).parentElement!
}

// Stroke colors of the brand mark paths in the toast.
const markStrokes = (root: ParentNode) =>
  Array.from(root.querySelectorAll("svg path[stroke]")).map((p) =>
    p.getAttribute("stroke"),
  )

describe("showReviewRequestToast", () => {
  it("RRT-01: 正常系: ロゴを単独で表示し、タイトルは翻訳文をそのまま表示する", async () => {
    const card = await showToast("light")
    // The logo comes first and holds the product name.
    expect(card.firstElementChild?.textContent).toBe("Selection Command")
    expect(screen.getByText(messages.review_request_title).textContent).toBe(
      messages.review_request_title,
    )
  })

  it("RRT-02: 正常系: ライトテーマでは通常のマークのロゴを表示する", async () => {
    const card = await showToast("light")
    expect(card.querySelector("rect")).toBeNull()
    expect(markStrokes(card)).toEqual([
      COLORS.graphite,
      COLORS.deepBlue,
      COLORS.graphite,
    ])
  })

  it("RRT-03: 正常系: ダークテーマでは反転したマークのロゴを表示する", async () => {
    const card = await showToast("dark")
    expect(card.querySelector("rect")).toBeNull()
    expect(markStrokes(card)).toEqual([
      COLORS.white,
      COLORS.softBlue,
      COLORS.white,
    ])
  })
})
