import { describe, it, expect, vi, afterEach } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

vi.mock("@/services/i18n", () => ({ t: (key: string) => key }))

import { TextStyle } from "../TextStyle"

// In alphabetical order, as the hover card window receives them.
const styles: FontCSS = {
  color: "rgb(0, 0, 0)",
  fontFamily: "Inter",
  fontSize: "16px",
  fontStyle: "normal",
  fontWeight: "400",
  letterSpacing: "normal",
  lineHeight: "24px",
}

describe("TextStyle", () => {
  afterEach(cleanup)

  it("TSR-01: 正常系: 渡されたキーの順によらず、決まった順に並べる", () => {
    render(<TextStyle styles={styles} />)
    const names = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.firstElementChild?.textContent)
    expect(names).toEqual([
      "Font Family",
      "Font Weight",
      "Font Style",
      "Font Size",
      "Color",
      "Line Height",
      "Letter Spacing",
    ])
  })

  it.each([
    ["TSR-02: 正常系: コピーできたことをボタンで伝える", true, "copied"],
    ["TSR-03: 異常系: コピーの失敗をボタンで伝える", false, "copyFailed"],
  ])("%s", async (_, succeeds, label) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const writeText = vi.fn(async (_text: string) => {
      if (!succeeds) throw new Error("denied")
    })
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    render(<TextStyle styles={styles} />)
    fireEvent.click(screen.getByRole("button"))
    await screen.findByRole("button", { name: `HoverCard_textStyle_${label}` })
    expect(writeText.mock.calls[0][0]).toMatch(/^font-family: Inter;\n/)
    vi.unstubAllGlobals()
  })
})
