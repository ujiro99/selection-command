import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  getSearchHostParams,
  getCommandCreateParams,
  getCommandRemoveParams,
  recordSettingFieldChange,
  recordHubLinkClick,
  recordOptionAction,
  beginCommandDialog,
  endCommandDialog,
  setOptionDialog,
  markCommandDialogAssistUsed,
  sendCommandSaveError,
  startOptionScreenTracking,
  __test,
} from "../optionScreenAnalytics"
import {
  sendEvent,
  sendHubLinkClick,
  prepareUnloadEventSender,
} from "@/services/analytics"
import { consumeOptionOpenSource } from "@/services/optionOpenSource"
import { readSelectionActivity } from "@/services/selectionActivity"
import { Storage } from "@/services/storage"
import { COMMAND_SOURCE_TYPE, OPEN_MODE } from "@/const"
import type { SelectionCommand } from "@/types"

vi.mock("@/services/analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/analytics")>()
  return {
    ...actual,
    sendEvent: vi.fn().mockResolvedValue(undefined),
    sendHubLinkClick: vi.fn().mockResolvedValue(undefined),
    prepareUnloadEventSender: vi.fn(),
  }
})

vi.mock("@/services/optionOpenSource", () => ({
  OPTION_OPEN_SOURCE: { DIRECT: "direct" },
  consumeOptionOpenSource: vi.fn(),
}))

vi.mock("@/services/selectionActivity", () => ({
  readSelectionActivity: vi.fn(),
}))

vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(true),
    addListener: vi.fn(() => () => {}),
  },
  LOCAL_STORAGE_KEY: {
    INSTALLED_AT: "installedAt",
    OPTION_PAGE_OPENED: "optionPageOpened",
  },
  SESSION_STORAGE_KEY: { OPTION_OPEN_SOURCE: "optionOpenSource" },
}))

const mockSendEvent = vi.mocked(sendEvent)
const NOW = new Date("2026-12-30T00:00:00Z").getTime()

const flushMicrotasks = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

const eventsNamed = (name: string) =>
  mockSendEvent.mock.calls.filter(([n]) => n === name).map(([, p]) => p)

describe("optionScreenAnalytics: search hosts", () => {
  beforeEach(() => {
    vi.mocked(chrome.i18n.getUILanguage).mockReturnValue("en")
  })

  it("OSA-01: 自分の言語の初期コマンドにあるサービスは own_default", () => {
    expect(getSearchHostParams("https://www.google.com/search?q=%s")).toEqual({
      search_host: "google.com",
      host_scope: "own_default",
    })
  })

  it("OSA-02: 別の言語の初期コマンドにだけあるサービスは other_locale_default", () => {
    expect(getSearchHostParams("https://www.amazon.co.jp/s?k=%s")).toEqual({
      search_host: "amazon.co.jp",
      host_scope: "other_locale_default",
    })
  })

  it("OSA-03: 既知でないサイトのドメインは送らず other とする", () => {
    expect(getSearchHostParams("https://intranet.example.co.jp/?q=%s")).toEqual(
      { search_host: "other", host_scope: "not_default" },
    )
    expect(getSearchHostParams("not a url")).toEqual({
      search_host: "other",
      host_scope: "not_default",
    })
  })

  it("OSA-04-a: 初期コマンドのサブドメインは初期メニューにあるとみなさない", () => {
    expect(
      getSearchHostParams("https://translate.google.com/?text=%s"),
    ).toEqual({ search_host: "google.com", host_scope: "not_default" })
  })

  it("OSA-04: 表示言語が変われば同じサービスでも own_default になる", () => {
    vi.mocked(chrome.i18n.getUILanguage).mockReturnValue("ja")

    expect(getSearchHostParams("https://www.amazon.co.jp/s?k=%s")).toEqual({
      search_host: "amazon.co.jp",
      host_scope: "own_default",
    })
  })
})

describe("optionScreenAnalytics: command parameters", () => {
  beforeEach(() => {
    __test.reset()
    vi.clearAllMocks()
  })

  it("OSA-05: 初期コマンドを削除したときだけ command_id を送る", () => {
    const base = { title: "x", searchUrl: "", openMode: OPEN_MODE.POPUP }

    expect(
      getCommandRemoveParams({
        ...base,
        id: "default-id",
        sourceType: COMMAND_SOURCE_TYPE.DEFAULT,
      } as SelectionCommand),
    ).toEqual({ source_type: "default", command_id: "default-id" })

    expect(
      getCommandRemoveParams({
        ...base,
        id: "own-id",
        sourceType: COMMAND_SOURCE_TYPE.SELF_CREATED,
      } as SelectionCommand),
    ).toEqual({ source_type: "selfCreated" })
  })

  it("OSA-06: AIプロンプトはサービスIDを送り、プロンプトは送らない", () => {
    const params = getCommandCreateParams({
      id: "1",
      title: "AI",
      openMode: OPEN_MODE.AI_PROMPT,
      aiPromptOption: {
        serviceId: "chatgpt",
        prompt: "secret prompt",
        openMode: OPEN_MODE.POPUP,
      },
    } as unknown as SelectionCommand)

    expect(params).toEqual({
      host_scope: "none",
      assist_used: "false",
      ai_service: "chatgpt",
    })
    expect(JSON.stringify(params)).not.toContain("secret")
  })
})

describe("optionScreenAnalytics: setting changes", () => {
  beforeEach(() => {
    __test.reset()
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("OSA-07: 変えた設定を、落ち着いてから1回だけ送る", () => {
    recordSettingFieldChange("startupMethod.method", {
      startupMethod: { method: "keyboard" },
    })
    recordSettingFieldChange("startupMethod.method", {
      startupMethod: { method: "contextMenu" },
    })
    expect(eventsNamed("option_setting_change")).toEqual([])

    vi.advanceTimersByTime(3000)
    expect(eventsNamed("option_setting_change")).toEqual([
      { setting: "startupMethod", value: "contextMenu" },
    ])

    // Later changes of the same setting are not sent again.
    recordSettingFieldChange("startupMethod.method", {
      startupMethod: { method: "keyboard" },
    })
    vi.advanceTimersByTime(3000)
    expect(eventsNamed("option_setting_change")).toHaveLength(1)
    expect(__test.getLeaveParams()).toEqual(
      expect.objectContaining({ settings_changed: 1 }),
    )
  })

  it("OSA-07-a: 真偽値の設定は値を送り、コマンドの編集と数値は値を送らない", () => {
    recordSettingFieldChange("followBrowserZoom", { followBrowserZoom: true })
    recordSettingFieldChange("commands.0.title", { commands: [] })
    recordSettingFieldChange("userStyles.1.value", { userStyles: [] })
    vi.advanceTimersByTime(3000)

    expect(eventsNamed("option_setting_change")).toEqual([
      { setting: "followBrowserZoom", value: "true" },
      { setting: "userStyles" },
    ])
  })
})

describe("optionScreenAnalytics: hub links", () => {
  beforeEach(() => {
    __test.reset()
    vi.clearAllMocks()
  })

  it("OSA-13: Hubへのリンクを送り、最後の操作として記録する", () => {
    recordHubLinkClick("banner")

    expect(sendHubLinkClick).toHaveBeenCalledWith("banner")
    expect(__test.getLeaveParams()).toEqual(
      expect.objectContaining({ last_action: "hub_link" }),
    )
  })
})

describe("optionScreenAnalytics: command dialog", () => {
  beforeEach(() => {
    __test.reset()
    vi.clearAllMocks()
  })

  it("OSA-08: 新規コマンドを保存せず閉じたら command_add_abandon を送る", () => {
    beginCommandDialog("search", true)
    markCommandDialogAssistUsed()
    sendCommandSaveError("search", "searchUrl", "invalid_string")
    endCommandDialog("cancel", 1)

    expect(eventsNamed("command_save_error")).toEqual([
      { command_type: "search", field: "searchUrl", reason: "invalid_string" },
    ])
    expect(eventsNamed("command_add_abandon")).toEqual([
      expect.objectContaining({
        stage: "edit",
        command_type: "search",
        filled_count: 1,
        had_error: "true",
        close_by: "cancel",
        assist_used: "true",
      }),
    ])
    expect(__test.getState().dialog).toBe("none")
  })

  it("OSA-09-a: 種類選びに戻ったあとは、編集ダイアログを閉じても種類選びが開いたまま", () => {
    beginCommandDialog("search", true)
    setOptionDialog("command_type")
    endCommandDialog("change_type", 0)

    expect(__test.getState().dialog).toBe("command_type")
  })

  it("OSA-09: 保存・種類の変更・既存コマンドの編集では送らない", () => {
    beginCommandDialog("search", true)
    endCommandDialog("saved", 2)
    beginCommandDialog("search", true)
    endCommandDialog("change_type", 0)
    beginCommandDialog("search", false)
    endCommandDialog("cancel", 2)

    expect(eventsNamed("command_add_abandon")).toEqual([])
  })
})

describe("optionScreenAnalytics: page tracking", () => {
  const unloadSender = vi.fn()

  beforeEach(() => {
    __test.reset()
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(NOW)
    vi.mocked(chrome.i18n.getUILanguage).mockReturnValue("en-GB")
    vi.mocked(prepareUnloadEventSender).mockResolvedValue(unloadSender as never)
    vi.mocked(consumeOptionOpenSource).mockResolvedValue("toolbar_icon")
    vi.mocked(readSelectionActivity).mockResolvedValue({
      selectedAt: NOW - 20_000,
      menuShownAt: NOW - 11 * 60 * 1000,
    })
    const stored: Record<string, unknown> = {
      installedAt: NOW - 5 * 60 * 1000,
      optionPageOpened: false,
    }
    vi.mocked(Storage.get).mockImplementation(
      (async (key: string) => stored[key] ?? null) as never,
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("OSA-10: 開いたときに経路・初回か・言語・選択からの時間を送る", async () => {
    await startOptionScreenTracking()

    expect(eventsNamed("option_screen_opened")).toEqual([
      {
        open_source: "toolbar_icon",
        tab_reused: "false",
        is_first_open: "true",
        minutes_since_install: 5,
        ui_locale: "en-GB",
        default_set: "global",
        ms_since_last_selection: 20_000,
        // Older than 10 minutes: not sent.
      },
    ])
    expect(Storage.set).toHaveBeenCalledWith("optionPageOpened", true)
  })

  it("OSA-10-a: 前に見たセクションに戻ると last_section はそのセクションになり、表示イベントは1回だけ", () => {
    __test.markSectionViewed("startupMethod")
    __test.markSectionViewed("commands")
    __test.markSectionViewed("startupMethod")

    expect(__test.getLeaveParams()).toEqual(
      expect.objectContaining({
        last_section: "startupMethod",
        sections_viewed: 2,
      }),
    )
    expect(eventsNamed("option_section_view")).toHaveLength(2)
  })

  it("OSA-10-b: 開いたままのタブが前面に出たら、1秒後に記録を読んで tab_reused で送る", async () => {
    await startOptionScreenTracking()
    const onChange = vi.mocked(Storage.addListener).mock.calls[0][1]
    vi.mocked(consumeOptionOpenSource).mockResolvedValueOnce("hub")
    // Fake setTimeout too: only Date is faked so far.
    vi.useRealTimers()
    vi.useFakeTimers()
    vi.setSystemTime(NOW + 60 * 1000)

    onChange({ source: "hub", at: NOW }, null)
    // The record was cleared by this page: not a new open.
    onChange(null, { source: "hub", at: NOW })
    await vi.advanceTimersByTimeAsync(1000)
    await flushMicrotasks()

    expect(eventsNamed("option_screen_opened")).toEqual([
      expect.objectContaining({ tab_reused: "false" }),
      {
        open_source: "hub",
        tab_reused: "true",
        is_first_open: "false",
        minutes_since_install: 6,
      },
    ])
  })

  it("OSA-10-c: 読み込み直したページが先に記録を読んだら送らない", async () => {
    await startOptionScreenTracking()
    const onChange = vi.mocked(Storage.addListener).mock.calls[0][1]
    vi.mocked(consumeOptionOpenSource).mockResolvedValueOnce("direct")
    vi.useRealTimers()
    vi.useFakeTimers()

    onChange({ source: "hub", at: NOW }, null)
    await vi.advanceTimersByTimeAsync(1000)
    await flushMicrotasks()

    expect(consumeOptionOpenSource).toHaveBeenCalledTimes(2)
    expect(eventsNamed("option_screen_opened")).toHaveLength(1)
  })

  it("OSA-11: 2回目の呼び出しでは何もしない", async () => {
    await startOptionScreenTracking()
    await startOptionScreenTracking()

    expect(eventsNamed("option_screen_opened")).toHaveLength(1)
  })

  it("OSA-12: 閉じるときに、最後の操作と件数を option_screen_leave で送る", async () => {
    await startOptionScreenTracking()
    recordOptionAction("command_create")
    recordOptionAction("command_remove")
    beginCommandDialog("aiPrompt", true)

    window.dispatchEvent(new Event("pagehide"))

    expect(unloadSender).toHaveBeenCalledWith(
      "option_screen_leave",
      expect.objectContaining({
        open_source: "toolbar_icon",
        commands_added: 1,
        commands_removed: 1,
        dialog_open: "command_edit",
        last_action: "dialog_open",
        sections_viewed: 0,
        // Not measured until the page is scrolled.
        max_scroll_pct: 0,
      }),
    )
  })
})
