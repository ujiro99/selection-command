import { describe, it, expect, vi, beforeEach } from "vitest"
import { isValidElement } from "react"
import { OPEN_MODE } from "@/const"

const openHoverCardWindow = vi.fn(async (..._: unknown[]) => true)
vi.mock("@/services/hoverCard/openWindow", () => ({
  openHoverCardWindow: (...args: unknown[]) => openHoverCardWindow(...args),
}))

const isIncognito = vi.fn(() => false)
vi.mock("@/lib/commandEnabled", () => ({
  isIncognito: () => isIncognito(),
}))

vi.mock("@/services/textStyle/fontStyle", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getFontCSS: () => ({ fontFamily: "Inter", fontSize: "16px" }),
}))

import { GetStyles } from "../getStyles"

const command = {
  id: "cmd-styles",
  title: "Get Styles",
  iconUrl: "",
  openMode: OPEN_MODE.GET_TEXT_STYLES,
}

describe("GetStyles", () => {
  beforeEach(() => {
    openHoverCardWindow.mockClear()
    isIncognito.mockReturnValue(false)
  })

  const execute = () =>
    GetStyles.execute({
      command,
      selectionText: "Hello",
      position: { x: 10, y: 20 },
      target: document.body,
    } as never)

  it("GS-01: 正常系: ホバーカードのウィンドウを選択の位置に開く", async () => {
    const result = await execute()
    expect(result).toBeUndefined()
    expect(openHoverCardWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "cmd-styles",
        hoverCardOption: { provider: "textStyle" },
      }),
      "Hello",
      { x: 10, y: 20 },
    )
  })

  it("GS-02: 正常系: シークレットでは従来どおり結果のポップアップに表を出す", async () => {
    isIncognito.mockReturnValue(true)
    const result = await execute()
    expect(isValidElement(result)).toBe(true)
    expect(openHoverCardWindow).not.toHaveBeenCalled()
  })

  it("GS-03: 異常系: シークレットで要素がなければ何も出さない", async () => {
    isIncognito.mockReturnValue(true)
    const result = await GetStyles.execute({
      command,
      selectionText: "",
      target: null,
    } as never)
    expect(result).toBeUndefined()
  })
})
