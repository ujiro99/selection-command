import { describe, it, expect, vi, afterEach } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import { Toaster, toast } from "sonner"
import { COLORS } from "@shared/branding"
import { themeContext, type ResolvedTheme } from "@/hooks/useTheme"
import { showReviewRequestToast } from "../ReviewRequestToast"

// Hoisted with vi.mock, which runs before the module body.
const messages = vi.hoisted<Record<string, string>>(() => ({
  review_request_title:
    "Selection Commandを使っていただき、ありがとうございます！",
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
  return (await screen.findByText(/ありがとうございます/)).closest("span")!
}

// Stroke colors of every brand mark path in the toast.
const markStrokes = (root: ParentNode) =>
  Array.from(root.querySelectorAll("svg path[stroke]")).map((p) =>
    p.getAttribute("stroke"),
  )

describe("showReviewRequestToast", () => {
  it("RRT-01: 正常系: タイトルの製品名をマークなしのロゴで表示する", async () => {
    const title = await showToast("light")
    expect(title.textContent).toBe(
      "Selection Commandを使っていただき、ありがとうございます！",
    )
    // The wordmark draws no mark; only the toast icon does.
    expect(markStrokes(title)).toHaveLength(0)
  })

  it("RRT-02: 正常系: ライトテーマでは縁なしの通常マークを表示する", async () => {
    const title = await showToast("light")
    const toastRoot = title.parentElement!.parentElement!
    expect(toastRoot.querySelector("rect")).toBeNull()
    expect(markStrokes(toastRoot)).toEqual([
      COLORS.graphite,
      COLORS.deepBlue,
      COLORS.graphite,
    ])
  })

  it("RRT-03: 正常系: ダークテーマでは縁なしの反転マークを表示する", async () => {
    const title = await showToast("dark")
    const toastRoot = title.parentElement!.parentElement!
    expect(toastRoot.querySelector("rect")).toBeNull()
    expect(markStrokes(toastRoot)).toEqual([
      COLORS.white,
      COLORS.softBlue,
      COLORS.white,
    ])
  })
})
