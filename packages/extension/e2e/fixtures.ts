import {
  test as base,
  chromium,
  Page,
  type BrowserContext,
  type Worker,
} from "@playwright/test"
import path from "path"
import { fileURLToPath } from "url"
import { attachSWConsole } from "./utils/logConsole"
import { getServiceWorker } from "./utils/windows"
import { fetchCfAuthToken } from "./utils/cfAuth"
import { routeHubToLocal } from "./utils/hubRoute"
import { BLOCK_ANALYTICS_ARG } from "./utils/blockAnalytics"
import {
  STORAGE_KEY,
  LOCAL_STORAGE_KEY,
  CMD_PREFIX,
} from "@/services/storage/const"
import { NEW_HUB_URL } from "./const"
import { ONBOARDING_PAGE_PATH } from "@/const"
// Must come before defaultSettings, which reads a build-time constant.
import { APP_VERSION } from "./utils/buildDefines"
import DefaultSettings from "@/services/option/defaultSettings"

import type { UserSettings, Command } from "@/types"
import type { CommandMetadata } from "@/types/command"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pathToExtension = path.join(__dirname, "../dist")

// The settings the extension reads while none are saved. Carries the
// extension's version, so that settings written from it are not migrated.
const defaultUserSettings = {
  ...DefaultSettings,
  settingVersion: APP_VERSION,
} as UserSettings

/** A context that can use the extension's APIs: its worker or a page of it. */
export type ExtensionContext = Pick<Worker, "evaluate">

/** Reads the user settings stored by the extension. */
export const readUserSettings = (
  target: ExtensionContext,
): Promise<UserSettings> =>
  target.evaluate(
    async ({ USER_KEY, defaults }) => {
      const result = await chrome.storage.sync.get<{
        [USER_KEY]: UserSettings
      }>(USER_KEY)
      // Nothing is saved until the settings are changed (#619), and the
      // extension reads the defaults then.
      return result[USER_KEY] ?? defaults
    },
    {
      USER_KEY: `${STORAGE_KEY.USER}` as const,
      defaults: defaultUserSettings,
    },
  )

/**
 * Reads the commands stored by the extension, from the sync and the local
 * storage, in the order of the command list.
 */
export const readCommands = (target: ExtensionContext): Promise<Command[]> =>
  target.evaluate(
    async ({ CMD_META_SYNC, CMD_META_LOCAL, CMD_PREFIX }) => {
      // 1. Load commands from sync storage.
      const { [CMD_META_SYNC]: syncMetaData } = await chrome.storage.sync.get<{
        [CMD_META_SYNC]: CommandMetadata
      }>(CMD_META_SYNC)
      const syncCount = syncMetaData?.count ?? 0

      const cmdSyncKey = (idx: number): string => `${CMD_PREFIX}${idx}`
      const syncKeys = Array.from({ length: syncCount }, (_, i) =>
        cmdSyncKey(i),
      )
      const syncResult = await chrome.storage.sync.get(syncKeys)
      const syncCommands = syncKeys.map((key) => syncResult[key] as Command)

      // 2. Load commands from local storage
      const { [CMD_META_LOCAL]: localMetaData } =
        await chrome.storage.local.get<{
          [CMD_META_LOCAL]: CommandMetadata
        }>(CMD_META_LOCAL)
      const localCount = localMetaData?.count ?? 0

      const cmdLocalKey = (idx: number): string => `${CMD_PREFIX}local-${idx}`
      const localKeys = Array.from({ length: localCount }, (_, i) =>
        cmdLocalKey(i),
      )
      const localResult = await chrome.storage.local.get(localKeys)
      const localCommands = localKeys.map((key) => localResult[key] as Command)

      return [...syncCommands, ...localCommands].filter((cmd) => cmd != null)
    },
    {
      CMD_META_SYNC: `${STORAGE_KEY.SYNC_COMMAND_METADATA}` as const,
      CMD_META_LOCAL: LOCAL_STORAGE_KEY.LOCAL_COMMAND_METADATA as const,
      CMD_PREFIX,
    },
  )

type StorageChangeMap = {
  [key: string]: chrome.storage.StorageChange
}
export type WaitForStorageChange = () => Promise<StorageChangeMap>

type Fixtures = {
  context: BrowserContext
  extensionId: string
  extensionBackground: Page
  getUserSettings: () => Promise<UserSettings>
  setUserSettings: (newSettings: Partial<UserSettings>) => Promise<UserSettings>
  getCommands: () => Promise<UserSettings["commands"]>
  isAllWindowsNormal: () => Promise<boolean>
  cfAccessCookie: string | null
}

/**
 * Custom test fixture that launches Chrome with the extension loaded.
 */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    // When running with --debug, PWDEBUG is set; show the browser window in that case.
    const isDebug = !!process.env.PWDEBUG
    const context = await chromium.launchPersistentContext("", {
      // headless: false is required so Playwright doesn't restrict extension loading.
      // --headless=new enables Chrome's new headless mode that supports extensions,
      // allowing tests to run in CI without a display.
      headless: false,
      args: [
        // Omit --headless=new in debug mode so the browser window is visible.
        ...(!isDebug ? ["--headless=new"] : []),
        `--disable-extensions-except=${pathToExtension}`,
        `--load-extension=${pathToExtension}`,
        BLOCK_ANALYTICS_ARG,
      ],
    })

    // Register the serviceworker listener BEFORE waiting for the SW so that
    // the very first startup logs (e.g. initHubExternalListener) are captured.
    // Without this, the SW may already be running when we call serviceWorkers()
    // and its early logs are lost before attachSWConsole is called.
    context.on("serviceworker", (worker) => attachSWConsole(worker))

    // Optionally serve the hub test page from a local build (E2E_HUB_BASE_URL).
    await routeHubToLocal(context)

    // Wait for the service worker to be ready before proceeding, so tests can interact with it immediately.
    const [sw] = context.serviceWorkers()
    if (!sw) {
      await context.waitForEvent("serviceworker")
      // attachSWConsole already called by the context.on listener above
    } else {
      // SW was already running when the listener was registered; attach manually
      attachSWConsole(sw)
    }

    // Wait for the install-time initialization to finish, so that the
    // onboarding tab it opens doesn't appear in the middle of a test.
    // The SW's onInstalled handler always opens the onboarding tab right
    // after the reset, so its presence marks the end of initialization.
    // Poll the URLs instead of matching the "page" event, since a new tab
    // may still be at about:blank when that event fires.
    await base.expect
      .poll(
        () =>
          context.pages().some((p) => p.url().includes(ONBOARDING_PAGE_PATH)),
        {
          message:
            "Onboarding tab should be opened after install-time initialization",
          timeout: 15000,
          intervals: [100],
        },
      )
      .toBe(true)

    await use(context)
    await context.close()
  },

  page: async ({ context }, use) => {
    const page = await context.newPage()
    await use(page)
  },

  extensionId: async ({ context }, use) => {
    // MV3: Get the extension ID from the service worker
    const serviceWorker = await getServiceWorker(context)
    const extensionId = serviceWorker.url().split("/")[2]
    await use(extensionId)
  },

  extensionBackground: async ({ context, extensionId }, use) => {
    const bg = await context.newPage()
    await bg.goto(`chrome-extension://${extensionId}/src/options_page.html`)
    await use(bg)
    await bg.close()
  },

  getCommands: async ({ context }, use) => {
    const serviceWorker = await getServiceWorker(context)
    await use(() => readCommands(serviceWorker))
  },

  getUserSettings: async ({ context }, use) => {
    const serviceWorker = await getServiceWorker(context)

    await use(() => readUserSettings(serviceWorker))
  },

  setUserSettings: async ({ context }, use) => {
    const serviceWorker = await getServiceWorker(context)

    await use(async (newSettings: Partial<UserSettings>) => {
      const result = await serviceWorker.evaluate(
        async ({
          settings,
          USER_KEY,
          defaults,
        }: {
          settings: Partial<UserSettings>
          USER_KEY: `${STORAGE_KEY.USER}`
          defaults: UserSettings
        }) => {
          const stored = await chrome.storage.sync.get<{
            [USER_KEY]: UserSettings
          }>(USER_KEY)
          // Nothing is saved until the settings are changed (#619).
          const updatedSettings = {
            ...(stored[USER_KEY] ?? defaults),
            ...settings,
          }
          await chrome.storage.sync.set({
            [USER_KEY]: updatedSettings,
          })
          return updatedSettings
        },
        {
          settings: newSettings,
          USER_KEY: `${STORAGE_KEY.USER}` as const,
          defaults: defaultUserSettings,
        },
      )
      return result
    })
  },

  isAllWindowsNormal: async ({ context }, use) => {
    const serviceWorker = await getServiceWorker(context)
    await use(async () => {
      const result = await serviceWorker.evaluate(async () => {
        const windows = await chrome.windows.getAll({ populate: false })
        return !windows.some((win) => win.type !== "normal")
      })
      return result
    })
  },

  cfAccessCookie: async ({ context }, use) => {
    const clientId = process.env.CF_ACCESS_CLIENT_ID
    const clientSecret = process.env.CF_ACCESS_CLIENT_SECRET

    let token: string | null = null

    if (clientId && clientSecret) {
      token = await fetchCfAuthToken(NEW_HUB_URL, clientId, clientSecret)
      if (token) {
        const { hostname } = new URL(NEW_HUB_URL)
        await context.addCookies([
          {
            name: "CF_Authorization",
            value: token,
            domain: hostname,
            path: "/",
            secure: true,
            httpOnly: true,
            sameSite: "None",
          },
        ])
      }
    }

    await use(token)
  },
})

export const expect = test.expect
