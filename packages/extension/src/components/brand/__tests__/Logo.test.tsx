import { describe, it, expect, afterEach } from "vitest"
import { cleanup } from "@testing-library/react"
import type { ResolvedTheme } from "@/hooks/themeContext"
import { MARK_STROKES, markStrokes, renderWithTheme } from "@/test/brand"
import { Logo } from "../Logo"

afterEach(() => {
  cleanup()
})

const renderLogo = (theme: ResolvedTheme) => renderWithTheme(<Logo />, theme)

describe("Logo", () => {
  it("LG-01: 正常系: ワードマークのテキストを読み上げ可能な形で含む", () => {
    const { container } = renderLogo("light")
    expect(container.textContent).toBe("Selection Command")
  })

  it("LG-02: 正常系: ライトテーマでは通常のマークを使う", () => {
    const { container } = renderLogo("light")
    expect(markStrokes(container)).toEqual(MARK_STROKES.light)
  })

  it("LG-03: 正常系: ダークテーマでは反転したマークを使う", () => {
    const { container } = renderLogo("dark")
    expect(markStrokes(container)).toEqual(MARK_STROKES.dark)
  })
})
