import { CMD_PREFIX } from "@/services/storage/const"
import { getServiceWorker } from "./utils/windows"
import { test, expect } from "./fixtures"
import { OptionsPage } from "./pages/OptionsPage"
import path from "path"
import { fileURLToPath } from "url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LINK_PREVIEW_SETTINGS_PATH = path.join(
  __dirname,
  "data/test-settings-link-preview.json",
)
const HUNDRED_COMMANDS_SETTINGS_PATH = path.join(
  __dirname,
  "data/test-settings-100-commands.json",
)

test.describe("Settings Page", () => {
  /**
   * E2E-80: Verify that importing a settings file with popup commands succeeds.
   */
  test("E2E-80: import settings with popup commands", async ({
    context,
    extensionId,
    getCommands,
  }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    // importSettings validates command count; if this succeeds, import worked
    await optionsPage.importSettings(undefined, { via: "ui" })
    await optionsPage.close()

    const commands = await getCommands()
    expect(commands).not.toBeNull()
    expect(commands.length).toBeGreaterThan(0)

    // Verify at least one popup command was imported
    const hasPopupCommand = commands.some((cmd) => cmd.openMode === "popup")
    expect(hasPopupCommand).toBe(true)
  })

  /**
   * E2E-81: Verify that importing a settings file with link preview configuration succeeds.
   */
  test("E2E-81: import settings with link preview configuration", async ({
    context,
    extensionId,
    getCommands,
    getUserSettings,
  }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings(LINK_PREVIEW_SETTINGS_PATH, { via: "ui" })
    await optionsPage.close()

    const userSettings = await getUserSettings()
    expect(userSettings.linkCommand).toBeDefined()
    expect(userSettings.linkCommand.enabled).toBe("Enable")
    expect(userSettings.linkCommand.openMode).toBe("previewSidePanel")
    expect(userSettings.linkCommand.sidePanelAutoHide).toBe(true)
    expect(userSettings.linkCommand.startupMethod.method).toBe("keyboard")
  })

  /**
   * E2E-82: Verify that importing 100+ commands succeeds without timeout or limit errors.
   */
  test("E2E-82: import settings with 100+ commands", async ({
    context,
    extensionId,
    getCommands,
  }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings(HUNDRED_COMMANDS_SETTINGS_PATH, {
      via: "ui",
    })
    await optionsPage.close()

    const commands = await getCommands()
    expect(commands).not.toBeNull()
    // 102 commands in the fixture + 1 "Search Commands on Hub" backfilled by migrate1_1_0
    expect(commands.length).toBe(103)
  })

  /**
   * E2E-83: Verify that exporting settings produces a valid JSON file with current settings.
   */
  test("E2E-83: export settings produces a valid JSON file", async ({
    context,
    extensionId,
    getCommands,
  }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings()

    const exportedContent = await optionsPage.exportSettings()
    await optionsPage.close()

    // Verify the exported content is valid JSON
    const exportedSettings = JSON.parse(exportedContent)
    expect(exportedSettings).toBeDefined()
    expect(exportedSettings.commands).toBeDefined()
    expect(Array.isArray(exportedSettings.commands)).toBe(true)
    expect(exportedSettings.commands.length).toBeGreaterThan(0)
  })

  test("E2E-83-a: preserve mixed storage order across export and UI import", async ({
    context,
    extensionId,
    getCommands,
  }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings()
    const settings = JSON.parse(await optionsPage.exportSettings())
    expect(settings.commands.length).toBeGreaterThanOrEqual(3)
    const worker = await getServiceWorker(context)
    const syncLimit = await worker.evaluate(
      () => chrome.storage.sync.QUOTA_BYTES_PER_ITEM,
    )
    // Exceed the sync item limit so only the middle of the first three commands goes local.
    settings.commands[1].searchUrl =
      "https://example.com/?q=" + "x".repeat(syncLimit)
    const ids = (commands: { id: string }[]) => commands.map(({ id }) => id)
    const expected = ids(settings.commands)
    await optionsPage.importSettings(settings, { via: "ui" })
    const storedIds = await worker.evaluate(async (prefix) => {
      type StoredCommands = Record<string, { id: string }>
      const sync = await chrome.storage.sync.get<StoredCommands>([
        prefix + "0",
        prefix + "1",
      ])
      const local = await chrome.storage.local.get<StoredCommands>(
        prefix + "local-0",
      )
      return [
        sync[prefix + "0"]?.id,
        local[prefix + "local-0"]?.id,
        sync[prefix + "1"]?.id,
      ]
    }, CMD_PREFIX)
    expect(storedIds).toEqual(expected.slice(0, 3))

    const exported = JSON.parse(await optionsPage.exportSettings())
    expect(ids(exported.commands)).toEqual(expected)

    await optionsPage.resetSettings()
    await optionsPage.importSettings(exported, { via: "ui" })
    const restored = JSON.parse(await optionsPage.exportSettings())
    expect(ids(restored.commands)).toEqual(expected)
    await optionsPage.close()
  })

  /**
   * E2E-84: Verify that resetting settings restores default values.
   */
  test("E2E-84: reset settings restores defaults", async ({
    context,
    extensionId,
    getCommands,
  }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()

    // Import non-default settings first
    await optionsPage.importSettings()
    const importedCommands = await getCommands()
    expect(importedCommands.length).toBeGreaterThan(0)

    // Reset settings
    await optionsPage.resetSettings()
    await optionsPage.close()

    // After reset, only the default commands should remain. Default commands
    // carry sourceType "default", while the imported ones don't.
    // Poll to tolerate storage propagation delay.
    await expect
      .poll(
        async () => {
          const commands = (await getCommands()) ?? []
          return (
            commands.length > 0 &&
            commands.every((cmd) => cmd.sourceType === "default")
          )
        },
        {
          message: "Commands should be restored to defaults after reset",
          timeout: 5000,
          intervals: [100, 250, 500],
        },
      )
      .toBe(true)
  })
})
