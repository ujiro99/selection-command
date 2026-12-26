import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SettingForm } from "../SettingForm"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { Settings } from "@/services/settings/settings"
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
vi.mock("@/components/option/editor/CommandList", () => ({
  CommandList: () => null,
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

const AUTO_SAVE_MS = 500
const LOADED_MS = 100

let stored: SettingsType

const zoomSwitch = () =>
  screen.getByRole("switch", { name: /Option_followBrowserZoom/ })

/** Tells the form that the stored settings were changed. */
const notifyChanged = () =>
  vi.mocked(Settings.addChangedListener).mock.calls.forEach(([cb]) => cb())

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

describe("SettingForm: auto-save", () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    stored = structuredClone({
      ...DefaultSettings,
      followBrowserZoom: true,
    }) as unknown as SettingsType
    vi.mocked(enhancedSettings.get).mockImplementation(
      async () => structuredClone(stored) as never,
    )
    vi.mocked(Settings.set).mockImplementation(async (data) => {
      stored = structuredClone(data)
      return true
    })
    render(<SettingForm />)
    await advance(LOADED_MS)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("SF-01: 正常系: 設定の再読み込み中に行った変更が保存される", async () => {
    await act(async () => notifyChanged())
    fireEvent.click(zoomSwitch())
    await advance(AUTO_SAVE_MS)

    expect(stored.followBrowserZoom).toBe(false)
  })

  it("SF-02: 正常系: 保存待ちの変更が、再読み込みで元の値に戻らない", async () => {
    fireEvent.click(zoomSwitch())
    await act(async () => notifyChanged())
    await advance(LOADED_MS)
    expect(zoomSwitch()).not.toBeChecked()

    await advance(AUTO_SAVE_MS)
    expect(stored.followBrowserZoom).toBe(false)
    expect(zoomSwitch()).not.toBeChecked()
  })

  it("SF-03: 正常系: 保存の途中で読んだ古い値が表示されず、保存後に読み直す", async () => {
    let finishSave = () => {}
    vi.mocked(Settings.set).mockImplementation(async (data) => {
      await new Promise<void>((resolve) => (finishSave = resolve))
      stored = structuredClone({ ...data, theme: "dark" }) as SettingsType
      return true
    })
    fireEvent.click(zoomSwitch())
    await advance(AUTO_SAVE_MS)
    await act(async () => notifyChanged())
    await advance(LOADED_MS)
    expect(zoomSwitch()).not.toBeChecked()

    const loads = vi.mocked(enhancedSettings.get).mock.calls.length
    await act(async () => finishSave())
    await advance(LOADED_MS)
    expect(enhancedSettings.get).toHaveBeenCalledTimes(loads + 1)
    expect(zoomSwitch()).not.toBeChecked()
  })

  it("SF-04: 正常系: 設定の読み込みだけでは保存されない", async () => {
    await act(async () => notifyChanged())
    await advance(AUTO_SAVE_MS + LOADED_MS)

    expect(Settings.set).not.toHaveBeenCalled()
  })
})
