import { describe, it, expect, afterEach } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { COLORS } from "@shared/branding"
import { themeContext, type ResolvedTheme } from "@/hooks/useTheme"
import { Logo } from "../Logo"

afterEach(() => {
  cleanup()
})

const renderLogo = (theme: ResolvedTheme) =>
  render(
    <themeContext.Provider value={theme}>
      <Logo />
    </themeContext.Provider>,
  )

// Stroke colors used by the rendered mark.
const strokesOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("path")).map((p) =>
    p.getAttribute("stroke"),
  )

describe("Logo", () => {
  it("LG-01: 正常系: ワードマークのテキストを読み上げ可能な形で含む", () => {
    const { container } = renderLogo("light")
    expect(container.textContent).toBe("Selection Command")
  })

  it("LG-02: 正常系: ライトテーマでは通常のマークを使う", () => {
    const { container } = renderLogo("light")
    expect(strokesOf(container)).toContain(COLORS.deepBlue)
    expect(strokesOf(container)).not.toContain(COLORS.white)
  })

  it("LG-03: 正常系: ダークテーマでは反転したマークを使う", () => {
    const { container } = renderLogo("dark")
    expect(strokesOf(container)).toContain(COLORS.softBlue)
    expect(strokesOf(container)).toContain(COLORS.white)
  })
})
