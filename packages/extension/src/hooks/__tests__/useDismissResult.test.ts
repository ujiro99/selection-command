import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderHook } from "@testing-library/react"

const isPointerOnPopup = vi.fn(() => false)
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isPointerOnPopup: () => isPointerOnPopup(),
}))

import { useDismissResult } from "../useDismissResult"
import { APP_ID } from "@/const"

describe("useDismissResult", () => {
  const handlers = { onSelectionChange: vi.fn(), onClickPage: vi.fn() }
  const changeSelection = () =>
    document.dispatchEvent(new Event("selectionchange"))
  const press = (el: Element) =>
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))

  beforeEach(() => {
    vi.clearAllMocks()
    isPointerOnPopup.mockReturnValue(false)
  })
  afterEach(() => document.body.replaceChildren())

  it("DR-01: 正常系: ページの選択が変わったら通知する", () => {
    renderHook(() => useDismissResult(true, handlers))
    changeSelection()
    expect(handlers.onSelectionChange).toHaveBeenCalledTimes(1)
  })

  it("DR-02: 正常系: 結果の上での選択では通知しない", () => {
    isPointerOnPopup.mockReturnValue(true)
    renderHook(() => useDismissResult(true, handlers))
    changeSelection()
    expect(handlers.onSelectionChange).not.toHaveBeenCalled()
  })

  it("DR-03: 正常系: ページのクリックだけを通知する", () => {
    renderHook(() => useDismissResult(true, handlers))
    const popup = document.createElement("div")
    popup.id = APP_ID
    document.body.append(popup)

    press(popup)
    expect(handlers.onClickPage).not.toHaveBeenCalled()
    press(document.body)
    expect(handlers.onClickPage).toHaveBeenCalledTimes(1)
  })

  it("DR-04: 境界値: 結果がない間は何もしない", () => {
    renderHook(() => useDismissResult(false, handlers))
    changeSelection()
    press(document.body)
    expect(handlers.onSelectionChange).not.toHaveBeenCalled()
    expect(handlers.onClickPage).not.toHaveBeenCalled()
  })
})
