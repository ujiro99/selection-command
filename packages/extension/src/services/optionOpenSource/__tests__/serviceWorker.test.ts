import { describe, it, expect, vi, beforeEach } from "vitest"
import { openOptionPageFrom } from "../serviceWorker"
import { clearOptionOpenSource, recordOptionOpenSource } from ".."
import { openOptionPage } from "@/services/chrome"
import { sendEvent } from "@/services/analytics"

vi.mock("..", () => ({
  recordOptionOpenSource: vi.fn().mockResolvedValue(undefined),
  clearOptionOpenSource: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("@/services/chrome", () => ({ openOptionPage: vi.fn() }))
vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: { OPTION_SCREEN_OPENED: "option_screen_opened" },
  sendEvent: vi.fn(),
}))

const mockOpen = vi.mocked(openOptionPage)

describe("openOptionPageFrom", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("OOSW-01: 経路を記録してから設定画面を開く", async () => {
    mockOpen.mockResolvedValue({
      tab: { id: 1 } as chrome.tabs.Tab,
      created: true,
    })

    await openOptionPageFrom("toolbar_icon")

    expect(recordOptionOpenSource).toHaveBeenCalledWith("toolbar_icon")
    expect(mockOpen).toHaveBeenCalledWith("src/options_page.html", undefined)
    expect(sendEvent).not.toHaveBeenCalled()
  })

  it("OOSW-02: 読み込み済みのタブを前面に出しただけなら、記録を消して tab_reused で送る", async () => {
    mockOpen.mockResolvedValue({
      tab: { id: 1 } as chrome.tabs.Tab,
      created: false,
      reused: true,
    })

    await openOptionPageFrom("toolbar_icon")

    expect(clearOptionOpenSource).toHaveBeenCalled()
    expect(sendEvent).toHaveBeenCalledWith(
      "option_screen_opened",
      { open_source: "toolbar_icon", tab_reused: "true" },
      "ServiceWorker",
    )
  })

  it("OOSW-03: ページが読み込まれるときは、ページに経路を読ませる", async () => {
    mockOpen.mockResolvedValue({
      tab: { id: 1 } as chrome.tabs.Tab,
      created: false,
      reused: false,
    })

    await openOptionPageFrom(
      "hub_edit",
      "src/options_page.html?editCommand=x#commands",
      7,
    )

    expect(mockOpen).toHaveBeenCalledWith(
      "src/options_page.html?editCommand=x#commands",
      7,
    )
    expect(clearOptionOpenSource).not.toHaveBeenCalled()
    expect(sendEvent).not.toHaveBeenCalled()
  })
})
