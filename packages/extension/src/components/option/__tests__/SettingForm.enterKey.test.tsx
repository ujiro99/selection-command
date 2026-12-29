import { act, render, screen } from "@testing-library/react"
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
// buttons of the list, and a dialog that is rendered inside the form (the
// dialogs of the option page do not use a portal).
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
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })
  })

  it("SF-05: Enter in an input of a dialog does not press a button of the form", async () => {
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("folder title"), "abc{Enter}")

    expect(onEditClick).not.toHaveBeenCalled()
    expect(screen.getByLabelText("folder title")).toHaveValue("abc")
  })

  it("SF-06: Enter still adds a new line in a textarea", async () => {
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("folder note"), "a{Enter}b")

    expect(screen.getByLabelText("folder note")).toHaveValue("a\nb")
    expect(onEditClick).not.toHaveBeenCalled()
  })

  it("SF-07: Enter on a focused button still presses it", async () => {
    const user = userEvent.setup()
    screen.getByText("edit command").focus()
    await user.keyboard("{Enter}")

    expect(onEditClick).toHaveBeenCalledTimes(1)
  })
})
