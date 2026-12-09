import { beforeEach, describe, expect, it, vi } from "vitest"
import { Settings } from "@/services/settings/settings"
import { ContextMenu } from "@/services/contextMenus"
import { openWhatsNewTab } from "@/services/whatsNew"
import { removeLegacyAuthSession } from "@/services/hub/serviceWorker"
import {
  isAnalyticsEnabled,
  getOrCreateClientId,
  sendEvent,
} from "@/services/analytics"
import { Storage } from "@/services/storage"
import { registerLifecycleListeners } from "../serviceWorker"

vi.mock("@/services/settings/settings", () => ({
  Settings: {
    initForInstall: vi.fn().mockResolvedValue(false),
    saveForExistingInstall: vi.fn(),
  },
}))
vi.mock("@/services/aiPromptFaviconSync", () => ({
  syncAiPromptFavicons: vi.fn(),
}))
vi.mock("@/services/contextMenus", () => ({
  ContextMenu: { init: vi.fn() },
}))
vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: {},
  sendEvent: vi.fn(),
  getOrCreateClientId: vi.fn().mockResolvedValue("client-id"),
  isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
  isAnalyticsAllowedIn: (s?: { analyticsEnabled?: boolean }) =>
    s?.analyticsEnabled !== false,
  getBrowserEnvironmentParams: vi.fn(() => ({})),
  toErrorMessageParam: vi.fn(() => "error"),
}))
vi.mock("@/services/installEnvironment", () => ({
  getInstallEnvironmentParams: vi.fn().mockResolvedValue({}),
}))
vi.mock("@/services/experiments", () => ({
  ensureOnboardingAssignment: vi.fn(),
}))
vi.mock("@/services/whatsNew", () => ({
  openWhatsNewTab: vi.fn(),
}))
vi.mock("@/services/hub/serviceWorker", () => ({
  removeLegacyAuthSession: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("@/services/storage", () => ({
  Storage: { addListener: vi.fn() },
  STORAGE_KEY: { USER: 0 },
}))
vi.mock("@/services/storage/backupCheck", () => ({
  checkAndPerformDailyBackup: vi.fn(),
  checkAndPerformWeeklyBackup: vi.fn(),
  checkAndPerformLegacyBackup: vi.fn(),
}))

type OnInstalled = (details: chrome.runtime.InstalledDetails) => Promise<void>

// Register the listeners and return the onInstalled handler.
const getOnInstalled = (): OnInstalled => {
  vi.mocked(chrome.runtime.onInstalled.addListener).mockClear()
  registerLifecycleListeners()
  return vi.mocked(chrome.runtime.onInstalled.addListener).mock
    .calls[0][0] as unknown as OnInstalled
}

describe("onInstalled", () => {
  beforeEach(() => {
    vi.mocked(openWhatsNewTab).mockReset()
    vi.mocked(Settings.saveForExistingInstall).mockReset()
    vi.mocked(ContextMenu.init).mockReset()
    vi.mocked(removeLegacyAuthSession).mockClear()
  })

  it("LC-01: 更新時は更新前のバージョンを渡してWhat's Newを開く", async () => {
    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(openWhatsNewTab).toHaveBeenCalledWith("1.4.1")
  })

  it("LC-02: インストール時はWhat's Newを開かない", async () => {
    await getOnInstalled()({
      reason: "install" as chrome.runtime.OnInstalledReason,
    })

    expect(openWhatsNewTab).not.toHaveBeenCalled()
  })

  it("LC-03: 既存設定の保存に失敗してもWhat's Newを開く", async () => {
    vi.mocked(Settings.saveForExistingInstall).mockRejectedValue(
      new Error("quota"),
    )
    vi.spyOn(console, "error").mockImplementation(() => {})

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(openWhatsNewTab).toHaveBeenCalledWith("1.4.1")
  })

  it("LC-04: What's Newのタブ作成を待たずにコンテキストメニューを初期化する", async () => {
    // A tab creation that never settles.
    vi.mocked(openWhatsNewTab).mockReturnValue(new Promise(() => {}))

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(ContextMenu.init).toHaveBeenCalled()
  })

  it("LC-05: 更新時は旧バージョンが保存したHubのセッションを削除する", async () => {
    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(removeLegacyAuthSession).toHaveBeenCalledTimes(1)
  })

  it("LC-06: インストール時はHubのセッション削除を行わない", async () => {
    await getOnInstalled()({
      reason: "install" as chrome.runtime.OnInstalledReason,
    })

    expect(removeLegacyAuthSession).not.toHaveBeenCalled()
  })

  it("LC-13: インストール時は同期済みの設定を残して既定値を保存し、その有無を送る", async () => {
    vi.mocked(sendEvent).mockClear()
    vi.mocked(Settings.initForInstall).mockClear()
    vi.mocked(Settings.initForInstall).mockResolvedValueOnce(true)

    await getOnInstalled()({
      reason: "install" as chrome.runtime.OnInstalledReason,
    })

    expect(Settings.initForInstall).toHaveBeenCalledTimes(1)
    expect(sendEvent).toHaveBeenCalledWith(
      undefined, // ANALYTICS_EVENTS is mocked as {}
      expect.objectContaining({ has_synced_settings: "true" }),
      expect.anything(),
    )
  })

  it("LC-14: 更新時は設定を初期化しない", async () => {
    vi.mocked(Settings.initForInstall).mockClear()

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(Settings.initForInstall).not.toHaveBeenCalled()
  })
})

describe("uninstall URL", () => {
  type SettingsListener = (
    newVal: { analyticsEnabled?: boolean } | undefined,
    oldVal: { analyticsEnabled?: boolean } | undefined,
  ) => void

  // Register the listeners and return the user settings change handler.
  const getSettingsListener = (): SettingsListener => {
    vi.mocked(Storage.addListener).mockClear()
    registerLifecycleListeners()
    return vi.mocked(Storage.addListener).mock.calls[0][1] as SettingsListener
  }

  const lastUninstallUrl = () =>
    vi.mocked(chrome.runtime.setUninstallURL).mock.calls.at(-1)?.[0]

  // Let the fire-and-forget update settle.
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  beforeEach(() => {
    vi.mocked(chrome.runtime.setUninstallURL).mockClear()
    vi.mocked(isAnalyticsEnabled).mockResolvedValue(true)
  })

  it("LC-07: 利用状況の送信が許可されていればインストールIDとバージョンを付ける", async () => {
    await getOnInstalled()({
      reason: "install" as chrome.runtime.OnInstalledReason,
    })

    expect(lastUninstallUrl()).toMatch(/\/uninstall\?client_id=client-id&v=/)
  })

  it("LC-08: 利用状況の送信がオフならインストールIDを付けない", async () => {
    vi.mocked(isAnalyticsEnabled).mockResolvedValue(false)

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(lastUninstallUrl()).toMatch(/\/uninstall$/)
  })

  it("LC-09: 送信設定をオフにするとアンインストールURLからインストールIDを外す", async () => {
    const onChanged = getSettingsListener()
    vi.mocked(isAnalyticsEnabled).mockResolvedValue(false)

    onChanged({ analyticsEnabled: false }, { analyticsEnabled: true })
    await flush()

    expect(lastUninstallUrl()).toMatch(/\/uninstall$/)
  })

  it("LC-10: 送信設定をオンに戻すとアンインストールURLにインストールIDを付ける", async () => {
    const onChanged = getSettingsListener()

    onChanged({ analyticsEnabled: true }, { analyticsEnabled: false })
    await flush()

    expect(lastUninstallUrl()).toMatch(/\?client_id=client-id&v=/)
  })

  it("LC-12: 送信設定をオンにしてすぐオフにしても、最後の設定に従う", async () => {
    const onChanged = getSettingsListener()
    // The update for "on" waits for the client_id, while the update for
    // "off" would otherwise finish first.
    let resolveClientId: (id: string) => void = () => {}
    vi.mocked(getOrCreateClientId).mockImplementationOnce(
      () => new Promise((resolve) => (resolveClientId = resolve)),
    )
    vi.mocked(isAnalyticsEnabled)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)

    onChanged({ analyticsEnabled: true }, { analyticsEnabled: false })
    onChanged({ analyticsEnabled: false }, { analyticsEnabled: true })
    await flush()
    resolveClientId("client-id")
    await flush()

    expect(lastUninstallUrl()).toMatch(/\/uninstall$/)
  })

  it("LC-11:送信設定が変わらない設定変更ではアンインストールURLを更新しない", async () => {
    const onChanged = getSettingsListener()

    onChanged({ analyticsEnabled: true }, {})
    onChanged({}, undefined)
    await flush()

    expect(chrome.runtime.setUninstallURL).not.toHaveBeenCalled()
  })
})
