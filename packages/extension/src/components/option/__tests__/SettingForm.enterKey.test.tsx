import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { SettingForm } from "../SettingForm"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import DefaultSettings from "@/services/option/defaultSettings"
import type { SettingsType } from "@/types"

vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  // The navigator of the test setup has no userAgent.
  isMac: () => false,
}))
vi.mock("@/services/settings/enhancedSettings", () => ({
  enhancedSettings: { get: vi.fn() },
}))
vi.mock("@/services/settings/settings", () => ({
  Settings: {
    set: vi.fn(),
    addChangedListener: vi.fn(),
    removeChangedListener: vi.fn(),
  },
}))

// The sections below are not needed to edit a value of the form.
vi.mock("@/components/option/editor/PopupPlacement", () => ({
  PopupPlacement: () => null,
}))
vi.mock("@/components/option/editor/PopupSpeed", () => ({
  PopupSpeed: () => null,
}))
// Stands in for the command list: a button without a type, like the edit
// buttons of the list, and a dialog rendered inside the settings (most dialogs
// of the option page do not use a portal).
const { onEditClick } = vi.hoisted(() => ({ onEditClick: vi.fn() }))
vi.mock("@/components/option/editor/CommandList", () => ({
  CommandList: () => (
    <div>
      <button onClick={onEditClick}>edit command</button>
      <div role="dialog">
        <input aria-label="folder title" />
        <textarea aria-label="folder note" />
      </div>
    </div>
  ),
}))
vi.mock("@/components/option/editor/PageRuleList", async () => {
  const { z } = await import("zod")
  return { PageRuleList: () => null, pageRuleSchema: z.any() }
})
vi.mock("@/components/option/editor/UserStyleList", () => ({
  UserStyleList: () => null,
}))
vi.mock("@/components/option/editor/ShortcutList", () => ({
  ShortcutList: () => null,
}))
vi.mock("@/components/option/PrivacySection", () => ({
  PrivacySection: () => null,
}))

let stored: SettingsType

describe("SettingForm: Enter key", () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    stored = structuredClone(DefaultSettings) as unknown as SettingsType
    vi.mocked(enhancedSettings.get).mockImplementation(
      async () => structuredClone(stored) as never,
    )
    render(<SettingForm />)
    await waitFor(() => expect(enhancedSettings.get).toHaveBeenCalled())
  })

  /** Counts the clicks on any button of the page while `run` runs. */
  const countButtonClicks = async (run: () => Promise<void>) => {
    let clicks = 0
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest("button")) clicks++
    }
    document.addEventListener("click", onClick, true)
    try {
      await run()
    } finally {
      document.removeEventListener("click", onClick, true)
    }
    return clicks
  }

  it("SF-05: 正常系: ダイアログの入力欄で Enter を押しても、ボタンが押されない", async () => {
    const user = userEvent.setup()
    const input = screen.getByLabelText("folder title")
    await user.type(input, "abc")

    const clicks = await countButtonClicks(() => user.keyboard("{Enter}"))

    expect(clicks).toBe(0)
    expect(onEditClick).not.toHaveBeenCalled()
    expect(input).toHaveValue("abc")
  })

  it("SF-06: 正常系: テキストエリアの Enter は改行になる", async () => {
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("folder note"), "a{Enter}b")

    expect(screen.getByLabelText("folder note")).toHaveValue("a\nb")
    expect(onEditClick).not.toHaveBeenCalled()
  })

  it("SF-07: 正常系: フォーカスのあるボタンは Enter で押せる", async () => {
    const user = userEvent.setup()
    screen.getByText("edit command").focus()
    await user.keyboard("{Enter}")

    expect(onEditClick).toHaveBeenCalledTimes(1)
  })
})
