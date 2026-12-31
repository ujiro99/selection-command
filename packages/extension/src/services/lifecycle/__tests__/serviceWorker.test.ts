import { beforeEach, describe, expect, it, vi } from "vitest"
import { Settings } from "@/services/settings/settings"
import { Storage, STORAGE_KEY } from "@/services/storage"
import { ContextMenu } from "@/services/contextMenus"
import { openWhatsNewTab } from "@/services/whatsNew"
import { removeLegacyAuthSession } from "@/services/hub/serviceWorker"
import {
  isAnalyticsEnabled,
  getOrCreateClientId,
  sendEvent,
} from "@/services/analytics"
import { restoreRemovedSyncData } from "@/services/settings/syncRestore"
import {
  allowSessionStorageInContentScripts,
  registerLifecycleListeners,
} from "../serviceWorker"

vi.mock("@/services/settings/settings", () => ({
  Settings: {
    initForInstall: vi.fn().mockResolvedValue(false),
  },
}))
vi.mock("@/services/settings/syncRestore", () => ({
  restoreRemovedSyncData: vi.fn().mockResolvedValue(0),
}))
vi.mock("@/services/aiPromptFaviconSync", () => ({
  syncAiPromptFavicons: vi.fn(),
}))
vi.mock("@/services/contextMenus", () => ({
  ContextMenu: { init: vi.fn() },
}))
vi.mock("@/services/analytics", () => ({
  ANALYTICS_EVENTS: { SYNC_DATA_RESTORED: "sync_data_restored" },
  sendEvent: vi.fn(),
  getOrCreateClientId: vi.fn().mockResolvedValue("client-id"),
  isAnalyticsEnabled: vi.fn().mockResolvedValue(true),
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
  Storage: { addListener: vi.fn(), has: vi.fn(), set: vi.fn() },
  STORAGE_KEY: { USER: 0, PRIVACY: 6 },
  LOCAL_STORAGE_KEY: { INSTALLED_AT: "installedAt" },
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
    vi.mocked(Storage.has).mockResolvedValue(true)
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
    vi.mocked(Storage.has).mockRejectedValue(new Error("quota"))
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

  it("LC-19: インストール時はインストール日時を保存し、更新時は保存しない", async () => {
    vi.mocked(Storage.set).mockClear()

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })
    expect(Storage.set).not.toHaveBeenCalledWith(
      "installedAt",
      expect.anything(),
    )

    await getOnInstalled()({
      reason: "install" as chrome.runtime.OnInstalledReason,
    })
    expect(Storage.set).toHaveBeenCalledWith("installedAt", expect.any(Number))
  })

  it("LC-14: 更新時は設定を初期化しない", async () => {
    vi.mocked(Settings.initForInstall).mockClear()

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(Settings.initForInstall).not.toHaveBeenCalled()
  })

  it("LC-07: 更新時は旧バージョンが保存したスターを削除する", async () => {
    const remove = vi.spyOn(chrome.storage.local, "remove")

    await getOnInstalled()({
      reason: "update" as chrome.runtime.OnInstalledReason,
      previousVersion: "1.4.1",
    })

    expect(remove).toHaveBeenCalledWith(["stars"])
  })
})

describe("uninstall URL", () => {
  type SettingsListener = (
    newVal: { analyticsEnabled?: boolean } | undefined,
    oldVal: { analyticsEnabled?: boolean } | undefined,
  ) => void

  // Register the listeners and return the privacy settings change handler.
  const getSettingsListener = (): SettingsListener => {
    vi.mocked(Storage.addListener).mockClear()
    registerLifecycleListeners()
    const [key, listener] = vi.mocked(Storage.addListener).mock.calls[0]
    expect(key).toBe(STORAGE_KEY.PRIVACY)
    return listener as SettingsListener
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

describe("settings removed from sync", () => {
  type OnStorageChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: chrome.storage.AreaName,
  ) => void

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  // Register the listeners and return the storage change listener.
  const getStorageListener = (): OnStorageChanged => {
    vi.mocked(chrome.storage.onChanged.addListener).mockClear()
    registerLifecycleListeners()
    const calls = vi.mocked(chrome.storage.onChanged.addListener).mock.calls
    // The last one registered, in case others are registered before it.
    return calls[calls.length - 1][0] as unknown as OnStorageChanged
  }

  const removal = { "0": { oldValue: { a: 1 } } }

  beforeEach(() => {
    vi.mocked(restoreRemovedSyncData).mockReset().mockResolvedValue(0)
    vi.mocked(sendEvent).mockClear()
  })

  it("LC-15: syncの変更を書き戻しの処理に渡し、書き戻したら件数を送る", async () => {
    vi.mocked(restoreRemovedSyncData).mockResolvedValue(3)

    getStorageListener()(removal, "sync")
    await flush()

    expect(restoreRemovedSyncData).toHaveBeenCalledWith(removal)
    expect(sendEvent).toHaveBeenCalledWith(
      "sync_data_restored",
      { key_count: 3 },
      expect.anything(),
    )
  })

  it("LC-16: 書き戻すものがなければイベントを送らない", async () => {
    getStorageListener()({ "0": { newValue: { a: 1 } } }, "sync")
    await flush()

    expect(restoreRemovedSyncData).toHaveBeenCalled()
    expect(sendEvent).not.toHaveBeenCalled()
  })

  it("LC-17: sync以外の変更は扱わない", async () => {
    getStorageListener()(removal, "local")
    await flush()

    expect(restoreRemovedSyncData).not.toHaveBeenCalled()
  })

  it("LC-18: 書き戻しに失敗しても例外を投げない", async () => {
    vi.mocked(restoreRemovedSyncData).mockRejectedValue(new Error("quota"))
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})

    getStorageListener()(removal, "sync")
    await flush()

    expect(consoleError).toHaveBeenCalled()
    expect(sendEvent).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })
})

describe("allowSessionStorageInContentScripts", () => {
  it("LC-07: content scriptへsession storageを開放する", async () => {
    vi.mocked(chrome.storage.session.setAccessLevel).mockClear()

    await allowSessionStorageInContentScripts()

    expect(chrome.storage.session.setAccessLevel).toHaveBeenCalledWith({
      accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS",
    })
  })

  it("LC-07b: 開放に失敗しても例外を投げない", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.mocked(chrome.storage.session.setAccessLevel).mockRejectedValueOnce(
      new Error("failed"),
    )

    await expect(allowSessionStorageInContentScripts()).resolves.toBeUndefined()
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})
