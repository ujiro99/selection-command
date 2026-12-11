import path from "path"
import fs from "fs"

import { expect, Page, type BrowserContext } from "@playwright/test"

import { TEST_IDS } from "@/testIds"
import { fileURLToPath } from "url"
import type { UserSettings } from "@/types"

// Mirrors COMMAND_SEARCH_ID in src/services/option/defaultSettings.ts.
// Not imported directly: that module pulls in aiPromptFallback.ts, which
// relies on a build-time define (__AI_SERVICES_JSON__) that isn't set
// when this file is loaded by the Playwright test runner.
const COMMAND_SEARCH_ID = "019f470a-cea5-7d6f-86cf-e7df9fb14ff1"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const TEST_SETTINGS_PATH = path.join(__dirname, "../data/test-settings.json")
export const MENU_STYLE_SETTINGS_PATH = path.join(
  __dirname,
  "../data/menu-layout-settings.json",
)
export const HOVER_CARD_SETTINGS_PATH = path.join(
  __dirname,
  "../data/hover-card-settings.json",
)
export const COMMAND_SEARCH_SETTINGS_PATH = path.join(
  __dirname,
  "../data/command-search-settings.json",
)

/**
 * Page Object for the extension's options page.
 * Encapsulates navigation and settings import interactions.
 */
export class OptionsPage {
  private page: Page | null

  constructor(
    private readonly context: BrowserContext,
    private readonly extensionId: string,
    private readonly getCommands: () => Promise<UserSettings["commands"]>,
  ) {
    this.page = null
  }

  /**
   * Navigate to the extension's options page.
   */
  async open(): Promise<void> {
    const url = `chrome-extension://${this.extensionId}/src/options_page.html`
    this.page = await this.context.newPage()
    await this.page.goto(url)
    await this.page.waitForLoadState("domcontentloaded")
  }

  /**
   * Close the options page if it's open.
   * Ensures that resources are cleaned up after tests.
   */
  async close(): Promise<void> {
    if (this.page) {
      await this.page.close()
      this.page = null
    }
  }

  /**
   * Import settings from a given file path, or a settings object.
   * Defaults to the standard test-settings.json.
   *
   * A settings object is useful when a test needs to embed an env-dependent
   * value (e.g. NEW_HUB_URL) into the imported commands, since a static JSON
   * file on disk cannot reference test-time constants.
   */
  async importSettings(
    settings: string | Record<string, unknown> = TEST_SETTINGS_PATH,
    { via = "storage" }: { via?: "storage" | "ui" } = {},
  ): Promise<void> {
    const isPath = typeof settings === "string"
    const rawJson = isPath
      ? fs.readFileSync(settings, "utf-8")
      : JSON.stringify(settings)

    if (via === "storage") {
      await this.importThroughWorker(JSON.parse(rawJson))
    } else {
      await this.importThroughUi(settings, rawJson)
    }

    // Use the settings we just imported to know the expected command count.
    // Note: the migrate1_1_0 step backfills the "Search Commands on Hub"
    // command for settings that predate it, so account for that here.
    const settingsJson = JSON.parse(rawJson)
    const commands: Array<{ id: string }> = settingsJson.commands ?? []
    const hasCommandSearch = commands.some((c) => c.id === COMMAND_SEARCH_ID)
    const expectedCommandCount = commands.length + (hasCommandSearch ? 0 : 1)

    // Wait for the settings to be loaded with commands
    await expect
      .poll(async () => await this.getCommands(), {
        message: "User settings should be loaded with commands after import",
        timeout: 5000,
        intervals: [40],
      })
      .toHaveLength(expectedCommandCount)
  }

  /**
   * Imports the settings in the service worker, with the same function the
   * options page uses (exposed only in the E2E build). Much faster than the
   * UI, which most tests don't test.
   */
  private async importThroughWorker(
    settings: Record<string, unknown>,
  ): Promise<void> {
    const worker =
      this.context.serviceWorkers()[0] ??
      (await this.context.waitForEvent("serviceworker"))
    await worker.evaluate(async (settings) => {
      const workerGlobal = globalThis as typeof globalThis & {
        __e2eImportSettings: (settings: unknown) => Promise<void>
      }
      await workerGlobal.__e2eImportSettings(settings)
    }, settings)
    // An open options page shows the settings it loaded: reload it.
    if (this.page) {
      await this.page.reload()
      await this.page.waitForLoadState("domcontentloaded")
    }
  }

  /** Imports the settings through the import dialog of the options page. */
  private async importThroughUi(
    settings: string | Record<string, unknown>,
    rawJson: string,
  ): Promise<void> {
    if (!this.page) {
      await this.open()
    }
    const page = this.page!

    // Open the import dialog
    await page.locator(`[data-testid="${TEST_IDS.importButton}"]`).click()

    // Set the file on the hidden file input
    const fileInput = page.locator(
      `[data-testid="${TEST_IDS.importFileInput}"]`,
    )
    if (typeof settings === "string") {
      await fileInput.setInputFiles(settings)
    } else {
      await fileInput.setInputFiles({
        name: "settings.json",
        mimeType: "application/json",
        buffer: Buffer.from(rawJson, "utf-8"),
      })
    }

    // Wait for the file to be read and OK button to be enabled
    const okButton = page.locator(`[data-testid="${TEST_IDS.optionDialogOk}"]`)
    await page.waitForFunction(
      (testId) => {
        const button = document.querySelector(
          `[data-testid="${testId}"]`,
        ) as HTMLButtonElement
        return button && !button.disabled
      },
      TEST_IDS.optionDialogOk,
      { timeout: 5000 },
    )

    // Confirm the import and wait for page reload.
    // Note: page.waitForLoadState("domcontentloaded") resolves immediately
    // if the page is already in that state (which it is here, from the
    // initial page load), so it doesn't actually wait for the reload
    // triggered by the import. Wait for a real "framenavigated" event
    // instead, which only fires on an actual navigation.
    const navPromise = page.waitForEvent("framenavigated")
    await okButton.click()
    await navPromise
    await page.waitForLoadState("domcontentloaded")
  }

  /**
   * Export current settings and return the downloaded file content as a string.
   */
  async exportSettings(): Promise<string> {
    if (!this.page) {
      await this.open()
      if (!this.page) {
        throw new Error("Failed to open options page")
      }
    }

    const downloadPromise = this.page.waitForEvent("download")
    await this.page.locator(`[data-testid="${TEST_IDS.exportButton}"]`).click()
    const download = await downloadPromise
    const filePath = await download.path()
    if (!filePath) throw new Error("Download path is null")
    return fs.readFileSync(filePath, "utf-8")
  }

  /**
   * Add a user style via the UI (add button → dialog → save).
   * Waits for the auto-save debounce to flush to storage.
   */
  async addUserStyle(name: string, value: string): Promise<void> {
    if (!this.page) throw new Error("Options page not open")
    const page = this.page

    const addButton = page.locator(
      `[data-testid="${TEST_IDS.userStyleAddButton}"]`,
    )
    await addButton.scrollIntoViewIfNeeded()
    await addButton.click()

    // Wait for the dialog content to appear
    const dialog = page.locator("#UserStyleDialog")
    await dialog.waitFor({ state: "visible", timeout: 3000 })

    // Open the variable name dropdown and select the target option
    const selectTrigger = dialog.locator('[role="combobox"]')
    await selectTrigger.click()
    await page.locator(`[data-value="${name}"]`).click()

    // Fill in the color/value field (after variable change resets the default)
    const valueInput = dialog.locator("input")
    await valueInput.evaluate((el: HTMLInputElement, v: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )?.set
      setter?.call(el, v)
      el.dispatchEvent(new Event("input", { bubbles: true }))
      el.dispatchEvent(new Event("change", { bubbles: true }))
    }, value)

    // Click the save button in the dialog
    await page
      .locator(`[data-testid="${TEST_IDS.userStyleSaveButton}"]`)
      .click()

    // Wait for the 500ms auto-save debounce to flush to storage
    await page.waitForTimeout(700)
  }

  /**
   * Remove a user style by variable name via the UI (remove button → confirm dialog).
   * Waits for the auto-save debounce to flush to storage.
   */
  async removeUserStyle(name: string): Promise<void> {
    if (!this.page) throw new Error("Options page not open")
    const page = this.page

    const item = page.locator(
      `[data-testid="${TEST_IDS.userStyleItem}"][data-name="${name}"]`,
    )
    await item.scrollIntoViewIfNeeded()
    await item
      .locator(`[data-testid="${TEST_IDS.userStyleRemoveButton}"]`)
      .click()

    const okButton = page.locator(
      `[data-testid="${TEST_IDS.userStyleRemoveOkButton}"]`,
    )
    await okButton.waitFor({ state: "visible", timeout: 3000 })
    await okButton.click()

    // Wait for the 500ms auto-save debounce to flush to storage
    await page.waitForTimeout(700)
  }

  /**
   * Change the linkCommand.openMode via UI selection.
   * Scrolls to the linkCommand section, opens the select dropdown,
   * picks the given mode, and waits for the auto-save debounce.
   */
  async setLinkCommandOpenMode(mode: string): Promise<void> {
    if (!this.page) {
      await this.open()
      if (!this.page) {
        throw new Error("Failed to open options page")
      }
    }
    const page = this.page

    const trigger = page.locator(
      `[data-testid="${TEST_IDS.selectTrigger("linkCommand.openMode")}"]`,
    )
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()

    const item = page.locator(`[data-testid="${TEST_IDS.selectItem(mode)}"]`)
    await item.waitFor({ state: "visible", timeout: 3000 })
    await item.click()

    // Wait for the 500ms auto-save debounce to flush to storage
    await page.waitForTimeout(700)
  }

  /**
   * Reset settings to defaults via the Reset button and confirm the dialog.
   */
  async resetSettings(): Promise<void> {
    if (!this.page) {
      await this.open()
      if (!this.page) {
        throw new Error("Failed to open options page")
      }
    }

    await this.page.locator(`[data-testid="${TEST_IDS.resetButton}"]`).click()

    // Wait for the confirm dialog and click OK
    const okButton = this.page.locator(
      `[data-testid="${TEST_IDS.optionDialogOk}"]`,
    )
    await okButton.waitFor({ state: "visible", timeout: 5000 })

    // The page reloads only after Settings.reset() has finished writing to
    // storage, so wait for that actual navigation. waitForLoadState() would
    // resolve immediately here (see importSettings), letting the caller close
    // the page while the reset is still in flight.
    const page = this.page
    const navPromise = page.waitForEvent("framenavigated", {
      predicate: (frame) => frame === page.mainFrame(),
    })
    await okButton.click()
    await navPromise
    await page.waitForLoadState("domcontentloaded")
  }

  async createCommandAndShare(): Promise<void> {
    if (!this.page) {
      await this.open()
      if (!this.page) {
        throw new Error("Failed to open options page")
      }
    }

    await this.page
      .locator(`[data-testid="${TEST_IDS.addCommandButton}"]`)
      .click()

    await this.page
      .locator(`[data-testid="${TEST_IDS.commandType("aiPrompt")}"]`)
      .click()

    await this.page.locator('[name="title"]').fill("Test Command")

    await this.page
      .locator(`[data-testid="${TEST_IDS.submitCommandButton}"]`)
      .click()

    await this.page
      .locator(`[data-testid="${TEST_IDS.shareCommandButton}"]`)
      .last()
      .click()
  }
}
