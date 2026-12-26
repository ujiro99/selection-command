import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import { OPEN_MODE } from "@/const"

const openHoverCardWindow = vi.fn(async (..._: unknown[]) => true)
vi.mock("@/services/hoverCard/openWindow", () => ({
  openHoverCardWindow: (...args: unknown[]) => openHoverCardWindow(...args),
}))

const isIncognito = vi.fn(() => false)
vi.mock("@/lib/commandEnabled", () => ({
  isIncognito: () => isIncognito(),
}))

const loadHoverCard = vi.fn()
vi.mock("@/services/hoverCard", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadHoverCard: (...args: unknown[]) => loadHoverCard(...args),
}))

import { HoverCard } from "../hoverCard"
import { HoverCardError } from "@/services/hoverCard"

const execute = (selectionText = "Hello") =>
  HoverCard.execute({
    command: {
      id: "cmd-1",
      title: "Translate",
      openMode: OPEN_MODE.HOVER_CARD,
      hoverCardOption: {
        provider: "translate",
        targetLanguage: "ja",
        wordLookup: true,
      },
    },
    selectionText,
    position: { x: 10, y: 20 },
  } as never)

describe("HoverCard", () => {
  beforeEach(() => {
    openHoverCardWindow.mockClear()
    loadHoverCard.mockReset()
    isIncognito.mockReturnValue(false)
  })

  it("HC-01: 正常系: 通常のウィンドウではホバーカードのウィンドウを開く", async () => {
    expect(await execute()).toBeUndefined()
    expect(openHoverCardWindow).toHaveBeenCalledWith(
      expect.objectContaining({ id: "cmd-1" }),
      "Hello",
      { x: 10, y: 20 },
    )
  })

  it("HC-02: 正常系: シークレットではウィンドウを開かず、結果をページ内に出す", async () => {
    isIncognito.mockReturnValue(true)
    loadHoverCard.mockResolvedValue("こんにちは")

    render(<>{await execute()}</>)

    expect(await screen.findByText("こんにちは")).toBeInTheDocument()
    expect(openHoverCardWindow).not.toHaveBeenCalled()
  })

  it("HC-03: 正常系: シークレットでは単語を辞書サイトに送らない", async () => {
    isIncognito.mockReturnValue(true)
    loadHoverCard.mockResolvedValue("result")

    render(<>{await execute()}</>)

    await waitFor(() => expect(loadHoverCard).toHaveBeenCalled())
    expect(loadHoverCard.mock.calls[0][0]).toEqual({
      provider: "translate",
      targetLanguage: "ja",
      wordLookup: false,
    })
    expect(loadHoverCard.mock.calls[0][1]).toBe("Hello")
    await screen.findByText("result")
  })

  it("HC-04: 異常系: シークレットで失敗したときは理由を出す", async () => {
    isIncognito.mockReturnValue(true)
    loadHoverCard.mockRejectedValue(new HoverCardError("tooLong"))

    render(<>{await execute()}</>)

    expect(await screen.findByText("HoverCard_tooLong")).toBeInTheDocument()
  })

  it("HC-05: 境界値: シークレットで選択がなければ、読み込まずに知らせる", async () => {
    isIncognito.mockReturnValue(true)

    render(<>{await execute("")}</>)

    expect(await screen.findByText("HoverCard_empty")).toBeInTheDocument()
    expect(loadHoverCard).not.toHaveBeenCalled()
  })
})
