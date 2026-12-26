import {
  chromium,
  test,
  expect,
  type BrowserContext,
  type Worker,
} from "@playwright/test"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  readCommands,
  readUserSettings,
  type ExtensionContext,
} from "./fixtures"
import { getServiceWorker } from "./utils/windows"
import { BLOCK_ANALYTICS_ARG } from "./utils/blockAnalytics"
import { OptionsPage } from "./pages/OptionsPage"
import { TestPage } from "./pages/TestPage"

/**
 * Upgrade from a released version to the current build (E2E-150, 151).
 *
 * The released version is installed from a zip in packages/extension/build
 * (the files `yarn zip` makes, which are not in the repository), so these
 * tests run only locally, and are skipped when no zip is found:
 * - E2E_UPGRADE_FROM=<version> picks the version, e.g. 1.4.2. By default,
 *   the latest version older than the current build.
 * - A zip of a release can be fetched with
 *   `gh release download v<version> --pattern '*.zip' --dir build`.
 *
 * The upgrade is done as Chrome does for an unpacked extension: the
 * extension's folder gets the files of the current build, and the extension
 * is reloaded from chrome://extensions, in developer mode. Chrome then runs
 * onInstalled with the reason "update". The extension keeps its ID, which
 * comes from the key in the manifest.
 * Starting Chrome again instead does not work: Chrome installs an extension
 * loaded with --load-extension anew on every start, which resets the
 * settings.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const EXTENSION_DIR = path.join(__dirname, "..")
const BUILD_DIR = path.join(EXTENSION_DIR, "build")
const DIST_DIR = path.join(EXTENSION_DIR, "dist")
const TEST_SETTINGS_PATH = path.join(__dirname, "data/test-settings.json")

const TEST_PAGE_URL = "https://ujiro99.github.io/selection-command/en/test"

// A command that is in the test settings, which is edited.
const EDITED_COMMAND_ID = "13b4e831-7fac-4b72-a1ae-c82655b3819e"
const EDITED_TITLE = "テストページ検索 (edited)"
// A command that is added to the test settings.
const ADDED_COMMAND_ID = "e2e-upgrade-added"
const ADDED_TITLE = "Upgrade Added"

// The command of the link preview, which holds its open mode, as the
// options page saves it.
const LINK_PREVIEW_COMMAND_ID = "$$drag-1"

// The link preview settings, all different from the defaults.
const LINK_COMMAND = {
  enabled: "Enable",
  openMode: "previewWindow",
  showIndicator: false,
  sidePanelAutoHide: true,
  startupMethod: {
    method: "drag",
    keyboardParam: "Alt",
    threshold: 100,
    leftClickHoldParam: 400,
  },
}

type Version = [number, number, number]

const parseVersion = (v: string): Version => v.split(".").map(Number) as Version

const compareVersion = (a: Version, b: Version): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

const currentVersion = (): string =>
  JSON.parse(fs.readFileSync(path.join(DIST_DIR, "manifest.json"), "utf-8"))
    .version

/**
 * Finds the zip of the version to upgrade from, in the build folder.
 * Returns null without the current build to upgrade to, so that the tests
 * are skipped instead of failing to load every spec file.
 */
const findOldZip = (): { version: string; zip: string } | null => {
  if (!fs.existsSync(BUILD_DIR)) return null
  if (!fs.existsSync(path.join(DIST_DIR, "manifest.json"))) return null
  const zips = fs
    .readdirSync(BUILD_DIR)
    .map((name) => ({ name, match: name.match(/_(\d+\.\d+\.\d+)\.zip$/) }))
    .filter(({ match }) => match != null)
    .map(({ name, match }) => ({
      version: match![1],
      zip: path.join(BUILD_DIR, name),
    }))
  const wanted = process.env.E2E_UPGRADE_FROM
  if (wanted) return zips.find((z) => z.version === wanted) ?? null
  const current = parseVersion(currentVersion())
  return (
    zips
      .filter((z) => compareVersion(parseVersion(z.version), current) < 0)
      .sort((a, b) =>
        compareVersion(parseVersion(b.version), parseVersion(a.version)),
      )[0] ?? null
  )
}

const launchOptions = (extensionDir: string) => ({
  headless: false,
  args: [
    "--headless=new",
    `--disable-extensions-except=${extensionDir}`,
    `--load-extension=${extensionDir}`,
    // The released versions installed here send their events to GA4.
    BLOCK_ANALYTICS_ARG,
  ],
})

const launch = async (
  extensionDir: string,
): Promise<{ context: BrowserContext; worker: Worker }> => {
  const context = await chromium.launchPersistentContext(
    "",
    launchOptions(extensionDir),
  )
  const worker = await getServiceWorker(context)
  return { context, worker }
}

/**
 * Returns the type of the window that shows a tab whose URL contains the
 * text, once the tab is there. Other tabs may open meanwhile, e.g. the
 * "What's new" page after the upgrade.
 */
const waitForWindowType = async (
  extension: ExtensionContext,
  urlPart: string,
): Promise<string | undefined> => {
  const findType = () =>
    extension.evaluate(async (urlPart) => {
      const tabs = await chrome.tabs.query({})
      const tab = tabs.find((t) => (t.url || t.pendingUrl)?.includes(urlPart))
      if (tab == null) return undefined
      return (await chrome.windows.get(tab.windowId)).type
    }, urlPart)
  await expect.poll(findType, { timeout: 10_000 }).toBeDefined()
  return findType()
}

/**
 * Runs a command in the root of the menu on the selected h2.
 */
const runFromMenu = async (
  context: BrowserContext,
  title: string,
): Promise<void> => {
  const page = await context.newPage()
  const testPage = new TestPage(page)
  await testPage.open()
  await testPage.selectText("h2")
  const menubar = await testPage.getMenuBar()
  await menubar.locator(`[role='menuitem'][aria-label='${title}']`).click()
}

const oldZip = findOldZip()

test.describe("Upgrade from a released version", () => {
  test.skip(
    !!process.env.CI || oldZip == null,
    "No zip of a released version in packages/extension/build, or no build in packages/extension/dist",
  )
  // The settings imported in the old version, and the upgrade.
  test.setTimeout(90_000)

  let workDir: string
  let extensionDir: string
  // The Chrome of the test, closed after the test even when it fails.
  let context: BrowserContext | undefined

  test.beforeEach(() => {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sc-upgrade-"))
    extensionDir = path.join(workDir, "extension")
    fs.mkdirSync(extensionDir)
    execFileSync("unzip", ["-q", oldZip!.zip, "-d", extensionDir])
  })

  test.afterEach(async () => {
    await context?.close()
    context = undefined
    fs.rmSync(workDir, { recursive: true, force: true })
  })

  /**
   * Installs the old version and imports the test settings there, with one
   * command edited, one added and the link preview settings changed.
   * @returns The commands and the user settings stored by the old version.
   */
  const setUpOldVersion = async () => {
    const launched = await launch(extensionDir)
    context = launched.context
    const { worker } = launched
    expect(
      await worker.evaluate(() => chrome.runtime.getManifest().version),
    ).toBe(oldZip!.version)
    // Wait for the install-time initialization, which resets the settings.
    await expect
      .poll(async () => (await readCommands(worker)).length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(0)
    await context.pages()[0]?.waitForTimeout(1_000)

    const settings = JSON.parse(fs.readFileSync(TEST_SETTINGS_PATH, "utf-8"))
    const edited = settings.commands.find(
      (c: { id: string }) => c.id === EDITED_COMMAND_ID,
    )
    const extensionId = worker.url().split("/")[2]
    const options = new OptionsPage(context, extensionId, () =>
      readCommands(worker),
    )
    await options.importSettings(
      {
        ...settings,
        commands: [
          ...settings.commands.map((c: { id: string }) => {
            if (c.id === EDITED_COMMAND_ID) {
              return {
                ...edited,
                title: EDITED_TITLE,
                searchUrl: `${TEST_PAGE_URL}?k=edited-%s`,
              }
            }
            if (c.id === LINK_PREVIEW_COMMAND_ID) {
              return { ...c, openMode: LINK_COMMAND.openMode }
            }
            return c
          }),
          {
            ...edited,
            id: ADDED_COMMAND_ID,
            title: ADDED_TITLE,
            searchUrl: `${TEST_PAGE_URL}?k=added-%s`,
          },
        ],
        linkCommand: LINK_COMMAND,
      },
      // The old version has no hook to import through its worker.
      { via: "ui" },
    )
    await options.close()

    return {
      context: launched.context,
      extensionId,
      commands: await readCommands(worker),
      settings: await readUserSettings(worker),
    }
  }

  /**
   * Upgrades the extension to the current build: replaces its files and
   * reloads it from chrome://extensions, in developer mode.
   * The extension's APIs are used from its options page afterwards, since
   * Playwright may not catch the new service worker.
   */
  const upgrade = async (context: BrowserContext, extensionId: string) => {
    fs.rmSync(extensionDir, { recursive: true, force: true })
    fs.cpSync(DIST_DIR, extensionDir, { recursive: true })

    const extensionsPage = await context.newPage()
    await extensionsPage.goto("chrome://extensions")
    await extensionsPage.evaluate(async (id) => {
      // chrome.developerPrivate is the private API of chrome://extensions.
      const developerPrivate = (
        chrome as unknown as {
          developerPrivate: {
            updateProfileConfiguration: (config: {
              inDeveloperMode: boolean
            }) => Promise<void>
            reload: (
              id: string,
              options: { failQuietly: boolean },
            ) => Promise<void>
          }
        }
      ).developerPrivate
      // Without developer mode, the reloaded extension stays disabled.
      await developerPrivate.updateProfileConfiguration({
        inDeveloperMode: true,
      })
      await developerPrivate.reload(id, { failQuietly: false })
    }, extensionId)
    await extensionsPage.close()

    const extensionPage = await context.newPage()
    await expect
      .poll(async () => {
        await extensionPage
          .goto(`chrome-extension://${extensionId}/src/options_page.html`)
          .catch(() => null)
        return extensionPage
          .evaluate(() => chrome.runtime.getManifest().version)
          .catch(() => null)
      })
      .toBe(currentVersion())
    return extensionPage as ExtensionContext
  }

  /**
   * E2E-150: The commands added and edited in the old version are kept, and
   * run, after the upgrade.
   */
  test("E2E-150: commands added and edited before the upgrade still work", async () => {
    const before = await setUpOldVersion()
    const { context } = before
    const extension = await upgrade(context, before.extensionId)

    // The same commands, in the same order, with the same contents.
    await expect
      .poll(async () =>
        (await readCommands(extension)).map(({ id, title }) => ({
          id,
          title,
        })),
      )
      .toEqual(before.commands.map(({ id, title }) => ({ id, title })))
    const commands = await readCommands(extension)
    for (const id of [EDITED_COMMAND_ID, ADDED_COMMAND_ID]) {
      expect(commands.find((c) => c.id === id)).toEqual(
        before.commands.find((c) => c.id === id),
      )
    }

    // Both run from the menu, in a popup window as set.
    await runFromMenu(context, EDITED_TITLE)
    expect(await waitForWindowType(extension, "?k=edited-")).toBe("popup")
    await runFromMenu(context, ADDED_TITLE)
    expect(await waitForWindowType(extension, "?k=added-")).toBe("popup")
  })

  /**
   * E2E-151: The link preview settings made in the old version are kept, and
   * used, after the upgrade.
   */
  test("E2E-151: link preview settings are kept after the upgrade", async () => {
    const before = await setUpOldVersion()
    expect(before.settings.linkCommand).toEqual(LINK_COMMAND)
    const { context } = before
    const extension = await upgrade(context, before.extensionId)

    expect((await readUserSettings(extension)).linkCommand).toEqual(
      LINK_COMMAND,
    )
    const linkPreviewCommand = (await readCommands(extension)).find(
      (c) => c.id === LINK_PREVIEW_COMMAND_ID,
    )
    expect(linkPreviewCommand?.openMode).toBe(LINK_COMMAND.openMode)

    // Dragging a link further than the threshold opens it in a window.
    const page = await context.newPage()
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.addLinks([`${TEST_PAGE_URL}?k=upgrade-preview`])
    const box = (await page.locator("#e2e-link-0").boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + LINK_COMMAND.startupMethod.threshold + 50, {
      steps: 10,
    })
    await page.mouse.up()
    // OpenMode previewWindow: a normal window, not a popup.
    expect(await waitForWindowType(extension, "upgrade-preview")).toBe("normal")
  })
})
