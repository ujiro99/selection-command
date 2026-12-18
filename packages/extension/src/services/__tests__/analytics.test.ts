import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { OPEN_MODE, SCREEN } from "@/const"
import { Storage } from "@/services/storage"
import {
  ANALYTICS_EVENTS,
  getCommandCreateEvent,
  getHubAddEvent,
  getOrCreateClientId,
  getClientIdAndHubLoggedIn,
  getBrowserEnvironmentParams,
  toErrorMessageParam,
  isAnalyticsEnabled,
  sendHubLinkClick,
  HUB_LINK_ROUTE,
} from "@/services/analytics"
import type { PrivacySettings } from "@/types"
import { isAnalyticsAllowedIn } from "@/services/analyticsSetting"

vi.mock("@/services/storage", () => ({
  Storage: { get: vi.fn(), set: vi.fn(), addListener: vi.fn() },
  STORAGE_KEY: { USER: 0, PRIVACY: 6 },
  LOCAL_STORAGE_KEY: { CLIENT_ID: "clientId", HUB_USER: "hubUser" },
  SESSION_STORAGE_KEY: { SESSION_DATA: "sessionData" },
}))

describe("getCommandCreateEvent", () => {
  it.each([
    [OPEN_MODE.POPUP, ANALYTICS_EVENTS.COMMAND_CREATE_SEARCH],
    [OPEN_MODE.WINDOW, ANALYTICS_EVENTS.COMMAND_CREATE_SEARCH],
    [OPEN_MODE.TAB, ANALYTICS_EVENTS.COMMAND_CREATE_SEARCH],
    [OPEN_MODE.BACKGROUND_TAB, ANALYTICS_EVENTS.COMMAND_CREATE_SEARCH],
    [OPEN_MODE.SIDE_PANEL, ANALYTICS_EVENTS.COMMAND_CREATE_SEARCH],
    [OPEN_MODE.AI_PROMPT, ANALYTICS_EVENTS.COMMAND_CREATE_AIPROMPT],
    [OPEN_MODE.API, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
    [OPEN_MODE.PAGE_ACTION, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
    [OPEN_MODE.LINK_POPUP, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
    [OPEN_MODE.COPY, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
    [OPEN_MODE.GET_TEXT_STYLES, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
    [OPEN_MODE.OPTION, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
    [OPEN_MODE.ADD_PAGE_RULE, ANALYTICS_EVENTS.COMMAND_CREATE_OTHER],
  ] as const)("maps openMode %s to %s", (openMode, expected) => {
    expect(getCommandCreateEvent(openMode)).toBe(expected)
  })
})

describe("ANALYTICS_EVENTS onboarding events", () => {
  it("defines the event names used by the onboarding flow", () => {
    expect(ANALYTICS_EVENTS.ONBOARDING_START).toBe("onboarding_start")
    expect(ANALYTICS_EVENTS.ONBOARDING_SKIP).toBe("onboarding_skip")
    expect(ANALYTICS_EVENTS.ONBOARDING_TEXT_SELECTION).toBe(
      "onboarding_text_selection",
    )
    expect(ANALYTICS_EVENTS.ONBOARDING_COMMAND_EXECUTE).toBe(
      "onboarding_command_execute",
    )
    expect(ANALYTICS_EVENTS.ONBOARDING_VALUE_REACHED).toBe(
      "onboarding_value_reached",
    )
    expect(ANALYTICS_EVENTS.ONBOARDING_COMPLETE).toBe("onboarding_complete")
  })
})

describe("getHubAddEvent", () => {
  it.each([
    [OPEN_MODE.POPUP, ANALYTICS_EVENTS.HUB_ADD_SEARCH],
    [OPEN_MODE.WINDOW, ANALYTICS_EVENTS.HUB_ADD_SEARCH],
    [OPEN_MODE.TAB, ANALYTICS_EVENTS.HUB_ADD_SEARCH],
    [OPEN_MODE.BACKGROUND_TAB, ANALYTICS_EVENTS.HUB_ADD_SEARCH],
    [OPEN_MODE.SIDE_PANEL, ANALYTICS_EVENTS.HUB_ADD_SEARCH],
    [OPEN_MODE.AI_PROMPT, ANALYTICS_EVENTS.HUB_ADD_AIPROMPT],
    [OPEN_MODE.API, ANALYTICS_EVENTS.HUB_ADD_OTHER],
    [OPEN_MODE.PAGE_ACTION, ANALYTICS_EVENTS.HUB_ADD_OTHER],
    [OPEN_MODE.LINK_POPUP, ANALYTICS_EVENTS.HUB_ADD_OTHER],
    [OPEN_MODE.COPY, ANALYTICS_EVENTS.HUB_ADD_OTHER],
    [OPEN_MODE.GET_TEXT_STYLES, ANALYTICS_EVENTS.HUB_ADD_OTHER],
    [OPEN_MODE.OPTION, ANALYTICS_EVENTS.HUB_ADD_OTHER],
    [OPEN_MODE.ADD_PAGE_RULE, ANALYTICS_EVENTS.HUB_ADD_OTHER],
  ] as const)("maps openMode %s to %s", (openMode, expected) => {
    expect(getHubAddEvent(openMode)).toBe(expected)
  })
})

describe("getOrCreateClientId", () => {
  beforeEach(() => {
    vi.mocked(Storage.get).mockReset()
    vi.mocked(Storage.set).mockReset()
  })

  it("returns the stored client_id without generating a new one", async () => {
    vi.mocked(Storage.get).mockResolvedValue("stored-id")

    await expect(getOrCreateClientId()).resolves.toBe("stored-id")
    expect(Storage.set).not.toHaveBeenCalled()
  })

  it("generates a single client_id for concurrent callers", async () => {
    vi.mocked(Storage.get).mockResolvedValue("")

    const ids = await Promise.all([
      getOrCreateClientId(),
      getOrCreateClientId(),
      getOrCreateClientId(),
    ])

    expect(new Set(ids).size).toBe(1)
    expect(Storage.set).toHaveBeenCalledTimes(1)
    expect(Storage.set).toHaveBeenCalledWith("clientId", ids[0])
  })

  it("retries after a failed attempt instead of caching the failure", async () => {
    vi.mocked(Storage.get)
      .mockRejectedValueOnce(new Error("storage error"))
      .mockResolvedValueOnce("stored-id")

    await expect(getOrCreateClientId()).rejects.toThrow("storage error")
    await expect(getOrCreateClientId()).resolves.toBe("stored-id")
  })
})

describe("isAnalyticsAllowedIn", () => {
  it.each([
    [{ analyticsEnabled: true }, true],
    [{ analyticsEnabled: false }, false],
    // Settings saved before the option existed lack it.
    [{}, true],
    [undefined, true],
    [null, true],
  ])("returns the allowed state for %o", (settings, expected) => {
    expect(isAnalyticsAllowedIn(settings)).toBe(expected)
  })
})

describe("isAnalyticsEnabled", () => {
  beforeEach(() => {
    vi.mocked(Storage.get).mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("reads the setting from the privacy settings", async () => {
    vi.mocked(Storage.get).mockResolvedValue({ analyticsEnabled: false })

    await expect(isAnalyticsEnabled()).resolves.toBe(false)
    expect(Storage.get).toHaveBeenCalledWith(6)
  })

  it.each([
    [{ analyticsEnabled: false }, true],
    [{ commandCountEnabled: false }, false],
    [{}, true],
  ])(
    "reads the command count setting for command executions (%o)",
    async (settings, expected) => {
      vi.mocked(Storage.get).mockResolvedValue(settings)

      await expect(
        isAnalyticsEnabled(ANALYTICS_EVENTS.SELECTION_COMMAND),
      ).resolves.toBe(expected)
    },
  )

  it("reads the usage data setting for other events", async () => {
    vi.mocked(Storage.get).mockResolvedValue({ commandCountEnabled: false })

    await expect(
      isAnalyticsEnabled(ANALYTICS_EVENTS.LINK_COMMAND),
    ).resolves.toBe(true)
  })

  it("sends nothing when the setting cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.mocked(Storage.get).mockRejectedValue(new Error("storage error"))

    await expect(isAnalyticsEnabled()).resolves.toBe(false)
  })
})

describe("getClientIdAndHubLoggedIn", () => {
  afterEach(() => {
    vi.mocked(chrome.storage.local.get).mockReset()
  })

  it("reports a logged-in Hub user only as a flag, without the user's id", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: { id: "user-1", name: "User" },
    } as never)

    const result = await getClientIdAndHubLoggedIn()

    expect(result).toEqual({ clientId: "client-1", hubLoggedIn: true })
    expect(JSON.stringify(result)).not.toContain("user-1")
  })

  it("reports logged out when no Hub user is stored", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)

    await expect(getClientIdAndHubLoggedIn()).resolves.toEqual({
      clientId: "client-1",
      hubLoggedIn: false,
    })
  })
})

describe("getBrowserEnvironmentParams", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reports brands without GREASE entries and the webdriver flag", () => {
    vi.stubGlobal("navigator", {
      webdriver: true,
      userAgentData: {
        brands: [
          { brand: "Not A(Brand", version: "8" },
          { brand: "Chromium", version: "141" },
          { brand: "Opera", version: "136" },
        ],
      },
    })

    expect(getBrowserEnvironmentParams()).toEqual({
      browser_brands: "Chromium/141,Opera/136",
      is_webdriver: "true",
    })
  })

  it("falls back to unknown when the browser does not expose them", () => {
    vi.stubGlobal("navigator", {})

    expect(getBrowserEnvironmentParams()).toEqual({
      browser_brands: "unknown",
      is_webdriver: "unknown",
    })
  })
})

describe("toErrorMessageParam", () => {
  it("uses the message of an Error", () => {
    expect(toErrorMessageParam(new Error("boom"))).toBe("boom")
  })

  it("masks URLs such as page addresses and extension paths", () => {
    expect(
      toErrorMessageParam(
        new Error(
          "Failed at chrome-extension://abcdef/src/app.js and https://example.com/a?b=c",
        ),
      ),
    ).toBe("Failed at <url> and <url>")
  })

  it("truncates to the GA4 parameter length limit", () => {
    expect(toErrorMessageParam("x".repeat(150))).toHaveLength(100)
  })
})

describe("sendHubLinkClick", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // Sending is disabled in tests (no measurement id), so the event is
  // observed through the debug log sendEvent emits before that guard.
  it.each(Object.values(HUB_LINK_ROUTE))(
    "sends hub_link_click for the %s route on the option screen",
    async (route) => {
      const debug = vi.spyOn(console, "debug").mockImplementation(() => {})

      await sendHubLinkClick(route)

      expect(debug).toHaveBeenCalledWith(
        expect.stringContaining(ANALYTICS_EVENTS.HUB_LINK_CLICK),
        { event_label: route },
        SCREEN.OPTION,
      )
    },
  )
})

describe("sendEvent payload", () => {
  // MEASUREMENT_ID and API_SECRET are read at module load, so the module is
  // re-imported after stubbing them to reach the actual fetch call.
  const loadSendEvent = async () => {
    vi.stubEnv("VITE_MEASUREMENT_ID", "G-TEST")
    vi.stubEnv("VITE_API_SECRET", "secret")
    vi.stubEnv("CI", "false")
    vi.resetModules()
    return (await import("@/services/analytics")).sendEvent
  }

  // The storage mock is re-created by resetModules, so it is read from the
  // module that the re-imported analytics module sees.
  const mockPrivacySettings = async (settings: unknown) => {
    const { Storage: FreshStorage } = await import("@/services/storage")
    vi.mocked(FreshStorage.get).mockResolvedValue(settings)
  }

  const sentBody = (fetchMock: ReturnType<typeof vi.fn>) =>
    JSON.parse(fetchMock.mock.calls[0][1].body as string)

  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({ text: async () => "" })
    vi.stubGlobal("fetch", fetchMock)
    vi.spyOn(console, "debug").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.mocked(chrome.storage.local.get).mockReset()
  })

  it("sends hub_logged_in=true without the user's id when logged in", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: { id: "user-1", name: "User" },
    } as never)
    const sendEvent = await loadSendEvent()

    await sendEvent(ANALYTICS_EVENTS.HUB_LINK_CLICK, { event_label: "x" })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = sentBody(fetchMock)
    expect(body).not.toHaveProperty("user_id")
    expect(body.client_id).toBe("client-1")
    expect(body.events[0].params).toMatchObject({
      event_label: "x",
      hub_logged_in: "true",
    })
    expect(JSON.stringify(body)).not.toContain("user-1")
  })

  it("sends hub_logged_in=false when logged out", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
    const sendEvent = await loadSendEvent()

    await sendEvent(ANALYTICS_EVENTS.HUB_LINK_CLICK, {})

    const body = sentBody(fetchMock)
    expect(body).not.toHaveProperty("user_id")
    expect(body.events[0].params.hub_logged_in).toBe("false")
  })

  it("does not let callers override hub_logged_in", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
    const sendEvent = await loadSendEvent()

    await sendEvent(ANALYTICS_EVENTS.HUB_LINK_CLICK, { hub_logged_in: "true" })

    expect(sentBody(fetchMock).events[0].params.hub_logged_in).toBe("false")
  })

  it("sends nothing when the user turned usage data off", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
    const sendEvent = await loadSendEvent()
    await mockPrivacySettings({ analyticsEnabled: false })

    await sendEvent(ANALYTICS_EVENTS.HUB_LINK_CLICK, {})

    expect(fetchMock).not.toHaveBeenCalled()
    // The install ID is neither read nor created.
    expect(chrome.storage.local.get).not.toHaveBeenCalled()
  })

  it("sends command executions while only usage data is turned off", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
    const sendEvent = await loadSendEvent()
    await mockPrivacySettings({ analyticsEnabled: false })

    await sendEvent(ANALYTICS_EVENTS.SELECTION_COMMAND, {})

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sentBody(fetchMock).events[0].name).toBe(
      ANALYTICS_EVENTS.SELECTION_COMMAND,
    )
  })

  it("sends no command executions when the user turned them off", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
    const sendEvent = await loadSendEvent()
    await mockPrivacySettings({ commandCountEnabled: false })

    await sendEvent(ANALYTICS_EVENTS.SELECTION_COMMAND, {})
    expect(fetchMock).not.toHaveBeenCalled()

    // Other events still follow the usage data setting.
    await sendEvent(ANALYTICS_EVENTS.HUB_LINK_CLICK, {})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("sends events when settings predate the usage data option", async () => {
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
    const sendEvent = await loadSendEvent()
    await mockPrivacySettings({ style: "horizontal" })

    await sendEvent(ANALYTICS_EVENTS.HUB_LINK_CLICK, {})

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("prepareUnloadEventSender", () => {
  const loadPrepare = async () => {
    vi.stubEnv("VITE_MEASUREMENT_ID", "G-TEST")
    vi.stubEnv("VITE_API_SECRET", "secret")
    vi.stubEnv("CI", "false")
    vi.resetModules()
    const { prepareUnloadEventSender } = await import("@/services/analytics")
    const { Storage: freshStorage, STORAGE_KEY } = await import(
      "@/services/storage"
    )
    const unsubscribe = vi.fn()
    const addListener = vi.mocked(freshStorage.addListener)
    addListener.mockReset().mockReturnValue(unsubscribe)
    vi.mocked(freshStorage.get).mockReset()
    const controller = new AbortController()
    abort = () => controller.abort()
    const changePrivacy = (value: PrivacySettings | undefined) => {
      const [key, listener] = addListener.mock.calls[0]
      expect(key).toBe(STORAGE_KEY.PRIVACY)
      listener(value, undefined)
    }
    return {
      prepare: () =>
        prepareUnloadEventSender(SCREEN.ONBOARDING, controller.signal),
      freshStorage,
      changePrivacy,
      unsubscribe,
    }
  }

  let abort: (() => void) | undefined
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({ text: async () => "" })
    vi.stubGlobal("fetch", fetchMock)
    vi.spyOn(console, "debug").mockImplementation(() => {})
    vi.mocked(chrome.storage.local.get).mockResolvedValue({
      clientId: "client-1",
      hubUser: null,
    } as never)
  })

  afterEach(() => {
    abort?.()
    abort = undefined
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.mocked(chrome.storage.local.get).mockReset()
  })

  it("starts the request synchronously, without reading storage again", async () => {
    const { prepare } = await loadPrepare()
    const send = await prepare()
    vi.mocked(chrome.storage.local.get).mockClear()

    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, { step: "search" })

    // No await between the call and the assertion: the page may be gone by
    // the next tick.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(chrome.storage.local.get).not.toHaveBeenCalled()
    const [, init] = fetchMock.mock.calls[0]
    expect(init.keepalive).toBe(true)
    const body = JSON.parse(init.body as string)
    expect(body.client_id).toBe("client-1")
    expect(body.events[0]).toMatchObject({
      name: ANALYTICS_EVENTS.ONBOARDING_LEAVE,
      params: { step: "search", screen: SCREEN.ONBOARDING },
    })
  })

  it("sends nothing when the user turned usage data off", async () => {
    const { prepare, freshStorage } = await loadPrepare()
    vi.mocked(freshStorage.get).mockResolvedValue({ analyticsEnabled: false })

    const send = await prepare()
    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, { step: "search" })

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("honors changes to usage data without changing the command-count preference", async () => {
    const { prepare, freshStorage, changePrivacy } = await loadPrepare()
    vi.mocked(freshStorage.get).mockResolvedValue({ analyticsEnabled: true })
    const send = await prepare()
    vi.mocked(freshStorage.get).mockClear()

    changePrivacy({ analyticsEnabled: false, commandCountEnabled: true })
    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, {})
    expect(fetchMock).not.toHaveBeenCalled()

    send(ANALYTICS_EVENTS.SELECTION_COMMAND, {})
    expect(fetchMock).toHaveBeenCalledTimes(1)

    changePrivacy({ analyticsEnabled: true, commandCountEnabled: false })
    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, {})
    send(ANALYTICS_EVENTS.SELECTION_COMMAND, {})
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(freshStorage.get).not.toHaveBeenCalled()
  })

  it("does not overwrite an opt-out with a stale initial read", async () => {
    const { prepare, freshStorage, changePrivacy } = await loadPrepare()
    let resolvePrivacy!: (settings: PrivacySettings) => void
    vi.mocked(freshStorage.get).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePrivacy = resolve
        }),
    )

    const pending = prepare()
    changePrivacy({ analyticsEnabled: false })
    resolvePrivacy({ analyticsEnabled: true })
    const send = await pending

    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, {})
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("does not send when sync removes the privacy setting", async () => {
    const { prepare, freshStorage, changePrivacy } = await loadPrepare()
    vi.mocked(freshStorage.get).mockResolvedValue({ analyticsEnabled: true })
    const send = await prepare()

    changePrivacy(undefined)
    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, {})
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("unsubscribes and disables the sender when the page effect is disposed", async () => {
    const { prepare, unsubscribe } = await loadPrepare()
    const send = await prepare()
    abort?.()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
    send(ANALYTICS_EVENTS.ONBOARDING_LEAVE, {})
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
