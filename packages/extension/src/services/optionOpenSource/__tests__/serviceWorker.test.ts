import { describe, it, expect, vi, beforeEach } from "vitest"
import { openOptionPageFrom } from "../serviceWorker"
import { clearOptionOpenSource, recordOptionOpenSource } from ".."
import { openOptionPage } from "@/services/chrome"

vi.mock("..", () => ({
  recordOptionOpenSource: vi.fn().mockResolvedValue(undefined),
  clearOptionOpenSource: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("@/services/chrome", () => ({ openOptionPage: vi.fn() }))

const mockOpen = vi.mocked(openOptionPage)

describe("openOptionPageFrom", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("OOSW-01: 経路を記録してから設定画面を開き、記録はページに読ませる", async () => {
    const result = { tab: { id: 1 } as chrome.tabs.Tab, created: true }
    mockOpen.mockResolvedValue(result)

    await expect(openOptionPageFrom("toolbar_icon")).resolves.toBe(result)

    expect(recordOptionOpenSource).toHaveBeenCalledWith("toolbar_icon")
    expect(mockOpen).toHaveBeenCalledWith("src/options_page.html", undefined)
    expect(clearOptionOpenSource).not.toHaveBeenCalled()
  })

  it("OOSW-02: パスと再利用しないタブを渡す", async () => {
    mockOpen.mockResolvedValue({ tab: undefined, created: false })

    await openOptionPageFrom(
      "hub_edit",
      "src/options_page.html?editCommand=x#commands",
      7,
    )

    expect(mockOpen).toHaveBeenCalledWith(
      "src/options_page.html?editCommand=x#commands",
      7,
    )
  })

  it("OOSW-03: 開けなかったときは記録を消し、エラーを返す", async () => {
    const error = new Error("no window")
    mockOpen.mockRejectedValue(error)

    await expect(openOptionPageFrom("toolbar_icon")).rejects.toBe(error)

    expect(clearOptionOpenSource).toHaveBeenCalled()
  })
})
