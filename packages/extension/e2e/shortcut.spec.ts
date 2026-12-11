import type { BrowserContext } from "@playwright/test"
import { test, expect } from "./fixtures"
import { OptionsPage } from "./pages/OptionsPage"
import { TestPage } from "./pages/TestPage"
import { getTabWindowInfo, simulateWindowFocus } from "./utils/windows"
import { waitForSidePanel } from "./utils/sidePanel"
import { TEST_IDS } from "@/testIds"
import { failClipboardReadInContentScript } from "./utils/clipboard"
import { readFileSync } from "node:fs"

const testSettings = JSON.parse(
  readFileSync(new URL("./data/test-settings.json", import.meta.url), "utf-8"),
)

/**
 * Runs the shortcut as a key press does: through the service worker's
 * chrome.commands.onCommand listener (exposed only in the E2E worker), with
 * the active tab, so that the side panel is pre-opened for the commands that
 * use it. Chrome passes the active tab to the listener.
 */
async function runShortcut(context: BrowserContext, commandName = "slot_1") {
  const worker = context.serviceWorkers()[0]
  await worker.evaluate(async (commandName) => {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    })
    const workerGlobal = globalThis as typeof globalThis & {
      __e2eOnCommand: (name: string, tab?: chrome.tabs.Tab) => Promise<void>
    }
    await workerGlobal.__e2eOnCommand(commandName, tab)
  }, commandName)
}

async function expectSearch(context: BrowserContext, text: string) {
  const resultPromise = context.waitForEvent("page")
  await runShortcut(context)
  const result = await resultPromise
  await expect(result).toHaveURL(
    `https://ujiro99.github.io/selection-command/en/test?k=${encodeURIComponent(text).replaceAll("%20", "+")}`,
  )
  return result
}

test.describe("Search shortcuts", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    const options = new OptionsPage(context, extensionId, getCommands)
    await options.importSettings({
      ...testSettings,
      shortcuts: {
        shortcuts: [
          {
            id: "slot_1",
            commandId: "13b4e831-7fac-4b72-a1ae-c82655b3819e",
            noSelectionBehavior: "useClipboard",
          },
          {
            id: "slot_2",
            commandId: "13b4e831-7fac-4b72-a1ae-c82655b3819e",
            noSelectionBehavior: "doNothing",
          },
        ],
      },
    })
    await options.close()
  })

  test("E2E-100: slot_1 runs the search command with the selected text in a popup that closes in background", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await page.bringToFront()
    await testPage.selectText("h2")
    const selection = await page.evaluate(() =>
      window.getSelection()!.toString(),
    )
    expect(selection).not.toBe("")
    const result = await expectSearch(context, selection)

    // The result is shown in a window of type "popup", which closes once the
    // focus returns to the source window, i.e. the popup goes to background.
    const source = await getTabWindowInfo(context, page)
    const popup = await getTabWindowInfo(context, result)
    expect(popup.windowType).toBe("popup")
    expect(popup.windowId).not.toBe(source.windowId)
    const closed = result.waitForEvent("close", { timeout: 5_000 })
    await simulateWindowFocus(context, source.windowId)
    await closed
  })

  test("E2E-101: Japanese, spaces, and symbols in the selected text are passed to the search URL", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await page.bringToFront()
    const text = "日本語 space & + ?"
    await page
      .locator("h2")
      .first()
      .evaluate((element, text) => {
        element.textContent = text
        const range = document.createRange()
        range.selectNodeContents(element)
        window.getSelection()!.removeAllRanges()
        window.getSelection()!.addRange(range)
      }, text)
    await expectSearch(context, text)
  })

  test("E2E-102: Searches with the clipboard when nothing is selected", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await new TestPage(page).open()
    await page.bringToFront()
    const text = "clipboard 日本語 & test"
    await page.evaluate(async (text) => {
      window.getSelection()!.removeAllRanges()
      await navigator.clipboard.writeText(text)
    }, text)
    await expectSearch(context, text)
  })

  test("E2E-103: Does nothing when nothing is selected with the DO_NOTHING setting", async ({
    context,
    page,
  }) => {
    await new TestPage(page).open()
    await page.bringToFront()
    await page.evaluate(() => window.getSelection()!.removeAllRanges())
    const worker = context.serviceWorkers()[0]
    const before = await worker.evaluate(() => chrome.tabs.query({}))
    await runShortcut(context, "slot_2")
    const after = await worker.evaluate(() => chrome.tabs.query({}))
    expect(after.map(({ id, url }) => ({ id, url }))).toEqual(
      before.map(({ id, url }) => ({ id, url })),
    )
  })

  test("E2E-104: Runs from the Service Worker on chrome:// pages without a content script", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await new TestPage(page).open()
    await page.bringToFront()
    const text = "fallback clipboard"
    await page.evaluate((text) => navigator.clipboard.writeText(text), text)
    await page.goto("chrome://version")
    await expectSearch(context, text)
  })

  test("E2E-105: slot_1 to slot_3 are registered in chrome.commands.getAll", async ({
    context,
  }) => {
    const commands = await context
      .serviceWorkers()[0]
      .evaluate(() => chrome.commands.getAll())
    for (const name of ["slot_1", "slot_2", "slot_3"]) {
      expect(commands).toContainEqual(
        expect.objectContaining({
          name,
          description: expect.any(String),
          shortcut: expect.any(String),
        }),
      )
    }
  })
})

const pageActionCases = [
  {
    id: "E2E-106",
    openMode: "popup",
    variable: "Clipboard",
    hasSelection: false,
  },
  {
    id: "E2E-107",
    openMode: "backgroundTab",
    variable: "Clipboard",
    hasSelection: false,
  },
  {
    id: "E2E-108",
    openMode: "popup",
    variable: "SelectedText",
    hasSelection: true,
  },
  {
    id: "E2E-109",
    openMode: "popup",
    variable: "SelectedText",
    hasSelection: false,
  },
  {
    id: "E2E-110",
    openMode: "backgroundTab",
    variable: "SelectedText",
    hasSelection: false,
  },
] as const

for (const { id, openMode, variable, hasSelection } of pageActionCases) {
  test(`${id}: PageAction shortcut / ${openMode} / {{${variable}}} / ${hasSelection ? "with selection" : "no selection"}`, async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    const targetUrl = "https://ujiro99.github.io/selection-command/en/test"
    const commandId = "shortcut-page-action"
    const options = new OptionsPage(context, extensionId, getCommands)
    await options.importSettings({
      ...testSettings,
      commands: [
        ...testSettings.commands,
        {
          id: commandId,
          title: "Shortcut PageAction",
          openMode: "pageAction",
          popupOption: { width: 600, height: 700 },
          pageActionOption: {
            startUrl: `${targetUrl}?shortcutPageAction=${id}`,
            openMode,
            steps: [
              {
                id: "start",
                param: { type: "start", label: "Start", url: targetUrl },
              },
              {
                id: "input",
                param: {
                  type: "input",
                  label: "Textarea",
                  selector: "//textarea",
                  selectorType: "xpath",
                  value: `Input: {{${variable}}}`,
                },
              },
              { id: "end", param: { type: "end", label: "End" } },
            ],
          },
        },
      ],
      shortcuts: {
        shortcuts: [
          { id: "slot_1", commandId, noSelectionBehavior: "useClipboard" },
        ],
      },
    })
    await options.close()

    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    const testPage = new TestPage(page)
    await testPage.open()
    await page.bringToFront()
    const clipboardText = `clipboard 日本語 & ${id}
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [documentUrl],
    })
[KeyA] {Enter} [] [[ {{`
    await page.evaluate(async (text) => {
      window.getSelection()!.removeAllRanges()
      await navigator.clipboard.writeText(text)
    }, clipboardText)

    let expectedText = clipboardText
    if (hasSelection) {
      await testPage.selectText("h2")
      expectedText = await page.evaluate(() =>
        window.getSelection()!.toString(),
      )
      expect(expectedText).not.toBe("")
      expect(expectedText).not.toBe(clipboardText)
    } else {
      expect(await page.evaluate(() => window.getSelection()!.toString())).toBe(
        "",
      )
    }

    if (openMode === "backgroundTab") {
      await context.serviceWorkers()[0].evaluate(() => {
        const workerGlobal = globalThis as typeof globalThis & {
          createdWindowCount: number
        }
        workerGlobal.createdWindowCount = 0
        chrome.windows.onCreated.addListener(
          () => workerGlobal.createdWindowCount++,
        )
      })
    }

    const resultPromise = context.waitForEvent("page")
    await runShortcut(context)
    const result = await resultPromise
    await expect(result).toHaveURL(`${targetUrl}?shortcutPageAction=${id}`)
    await expect(result.locator("textarea")).toHaveValue(
      `Input: ${expectedText}`,
      { timeout: 10_000 },
    )

    const resultTab = await context
      .serviceWorkers()[0]
      .evaluate(async (url) => {
        const [tab] = await chrome.tabs.query({ url })
        return {
          active: tab.active,
          windowType: (await chrome.windows.get(tab.windowId)).type,
        }
      }, result.url())
    expect(resultTab.windowType).toBe(openMode === "popup" ? "popup" : "normal")
    if (openMode === "backgroundTab") {
      const createdWindowCount = await context
        .serviceWorkers()[0]
        .evaluate(
          () =>
            (globalThis as typeof globalThis & { createdWindowCount: number })
              .createdWindowCount,
        )
      expect(createdWindowCount).toBe(0)
      expect(resultTab.active).toBe(false)
      expect(await page.evaluate(() => document.hasFocus())).toBe(true)
      if (id === "E2E-107") {
        const worker = context.serviceWorkers()[0]
        const getDocumentId = () =>
          worker.evaluate(async () => {
            const contexts = await chrome.runtime.getContexts({
              contextTypes: ["OFFSCREEN_DOCUMENT"],
            })
            return contexts[0]?.documentId
          })
        const documentId = await getDocumentId()
        expect(documentId).toBeTruthy()
        const nextText = "Updated clipboard [second] 日本語"
        await page.evaluate(
          (text) => navigator.clipboard.writeText(text),
          nextText,
        )
        const nextResultPromise = context.waitForEvent("page")
        await runShortcut(context)
        const nextResult = await nextResultPromise
        await expect(nextResult.locator("textarea")).toHaveValue(
          `Input: ${nextText}`,
          { timeout: 10_000 },
        )
        expect(await getDocumentId()).toBe(documentId)
        expect(await page.evaluate(() => document.hasFocus())).toBe(true)
        expect(
          await worker.evaluate(
            () =>
              (globalThis as typeof globalThis & { createdWindowCount: number })
                .createdWindowCount,
          ),
        ).toBe(0)
      }
    }
  })
}

/**
 * AiPrompt commands run from a shortcut. The prompt of "Gemini - 日本語"
 * expands {{SelectedText}}, which is the clipboard text when nothing is
 * selected (noSelectionBehavior: useClipboard).
 */
test.describe("AiPrompt shortcuts", () => {
  const GEMINI_COMMAND_ID = "1d320825-1e78-5f98-b73c-1bb48412e98c"
  const PROMPT = "以下について解説してください。"

  const importAiShortcut = async (
    options: OptionsPage,
    openMode: "popup" | "sidePanel",
  ) => {
    const commandId = `shortcut-ai-${openMode}`
    const gemini = testSettings.commands.find(
      (c: { id: string }) => c.id === GEMINI_COMMAND_ID,
    )
    await options.importSettings({
      ...testSettings,
      commands: [
        ...testSettings.commands,
        {
          ...gemini,
          id: commandId,
          title: `Shortcut AI (${openMode})`,
          aiPromptOption: { ...gemini.aiPromptOption, openMode },
        },
      ],
      shortcuts: {
        shortcuts: [
          { id: "slot_1", commandId, noSelectionBehavior: "useClipboard" },
        ],
      },
    })
    await options.close()
  }

  /**
   * E2E-111: Without a selection, the AiPrompt command opens in a popup with
   * the clipboard text in the prompt.
   */
  test("E2E-111: AiPrompt shortcut / popup / clipboard when nothing is selected", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    await importAiShortcut(
      new OptionsPage(context, extensionId, getCommands),
      "popup",
    )
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await new TestPage(page).open()
    await page.bringToFront()
    const clipboardText = "shortcut clipboard 日本語"
    await page.evaluate(async (text) => {
      window.getSelection()!.removeAllRanges()
      await navigator.clipboard.writeText(text)
    }, clipboardText)

    const resultPromise = context.waitForEvent("page")
    await runShortcut(context)
    const result = await resultPromise
    await result.waitForURL(/gemini/)
    expect((await getTabWindowInfo(context, result)).windowType).toBe("popup")

    const prompt = result.getByText(PROMPT).first()
    await expect(prompt).toBeVisible({ timeout: 10_000 })
    await expect(result.getByText(clipboardText).first()).toBeVisible()
  })

  /**
   * E2E-112: With a selection, the AiPrompt command opens in the side panel
   * with the selected text in the prompt.
   */
  test("E2E-112: AiPrompt shortcut / side panel / selected text", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    await importAiShortcut(
      new OptionsPage(context, extensionId, getCommands),
      "sidePanel",
    )
    const testPage = new TestPage(page)
    await testPage.open()
    await page.bringToFront()
    await testPage.selectText("h2")
    const selection = await page.evaluate(() =>
      window.getSelection()!.toString().trim(),
    )
    expect(selection).not.toBe("")
    const pageCount = context.pages().length

    await runShortcut(context)

    const sidePanel = await waitForSidePanel(context, page, /gemini/)
    const hasPrompt = () =>
      sidePanel
        .evaluate<boolean>(
          `(() => {
            const text = document.body?.innerText ?? ""
            return text.includes(${JSON.stringify(PROMPT)}) &&
              text.includes(${JSON.stringify(selection)})
          })()`,
        )
        // The side panel may be navigating: not found yet.
        .catch(() => false)
    await expect.poll(hasPrompt, { timeout: 15_000 }).toBe(true)
    expect(context.pages()).toHaveLength(pageCount)
  })

  /**
   * E2E-115: Without a selection, the AiPrompt command opens in the side
   * panel with the clipboard text in the prompt. As in E2E-114, the content
   * script can't read the clipboard, as when the pre-opened side panel has
   * the focus.
   */
  test("E2E-115: AiPrompt shortcut / side panel / clipboard when nothing is selected", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    await importAiShortcut(
      new OptionsPage(context, extensionId, getCommands),
      "sidePanel",
    )
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await new TestPage(page).open()
    await page.bringToFront()
    await failClipboardReadInContentScript(context, page)
    const clipboardText = "ai side panel clipboard"
    await page.evaluate(async (text) => {
      window.getSelection()!.removeAllRanges()
      await navigator.clipboard.writeText(text)
    }, clipboardText)
    const pageCount = context.pages().length

    await runShortcut(context)

    const sidePanel = await waitForSidePanel(context, page, /gemini/)
    const hasPrompt = () =>
      sidePanel
        .evaluate<boolean>(
          `(() => {
            const text = document.body?.innerText ?? ""
            return text.includes(${JSON.stringify(PROMPT)}) &&
              text.includes(${JSON.stringify(clipboardText)})
          })()`,
        )
        // The side panel may be navigating: not found yet.
        .catch(() => false)
    await expect.poll(hasPrompt, { timeout: 15_000 }).toBe(true)
    expect(context.pages()).toHaveLength(pageCount)
  })
})

/**
 * E2E-113: The commands to choose for a shortcut on the options page are
 * listed in the same order as the command list, folders included.
 */
test("E2E-113: shortcut command options follow the order of the command list", async ({
  context,
  extensionId,
  getCommands,
  page,
}) => {
  const options = new OptionsPage(context, extensionId, getCommands)
  await options.importSettings()
  await options.close()
  await page.goto(`chrome-extension://${extensionId}/src/options_page.html`)

  // Titles of the folders and commands in the command list section.
  const rows = page.locator("p.text-lg > span.text-base.truncate")
  await rows.first().waitFor()
  const listTitles = await rows.allInnerTexts()
  expect(listTitles.length).toBeGreaterThan(1)

  // Options of the first shortcut, without the placeholder. An option may
  // have a second line (e.g. "only with a text selection").
  const trigger = page.getByTestId(
    TEST_IDS.selectTrigger("shortcuts.shortcuts.0.commandId"),
  )
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  const items = page.locator(
    '[data-testid^="select-item-"]:not([data-testid="select-item-_placeholder_"])',
  )
  await items.first().waitFor()
  const optionTitles = (await items.allInnerTexts()).map(
    (text) => text.split("\n")[0],
  )

  expect(optionTitles).toEqual(listTitles)
})

/**
 * E2E-114: Without a selection, a search command with OpenMode SidePanel
 * runs with the clipboard text, and shows the result in the side panel of
 * the current tab (noSelectionBehavior: useClipboard).
 * As all the shortcut tests do, it runs through the onCommand listener,
 * which pre-opens the side panel. The side panel then has the focus, and the page
 * can't read the clipboard: headless Chrome does not move the focus, so the
 * content script's clipboard read is made to fail as it does then.
 */
test("E2E-114: SidePanel shortcut runs with the clipboard when nothing is selected", async ({
  context,
  extensionId,
  getCommands,
  page,
}) => {
  const options = new OptionsPage(context, extensionId, getCommands)
  await options.importSettings({
    ...testSettings,
    shortcuts: {
      shortcuts: [
        {
          id: "slot_1",
          commandId: "cmd-test-sidepanel",
          noSelectionBehavior: "useClipboard",
        },
      ],
    },
  })
  await options.close()

  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await new TestPage(page).open()
  await page.bringToFront()
  await failClipboardReadInContentScript(context, page)
  const clipboardText = "side-panel-clipboard"
  await page.evaluate(async (text) => {
    window.getSelection()!.removeAllRanges()
    await navigator.clipboard.writeText(text)
  }, clipboardText)
  const pageCount = context.pages().length

  await runShortcut(context)

  const sidePanel = await waitForSidePanel(
    context,
    page,
    new RegExp(`\\?k=${clipboardText}`),
  )
  await expect
    .poll(() =>
      sidePanel
        .evaluate<string | null>(
          "document.querySelector('[data-testid=searchQuery]')?.textContent ?? null",
        )
        // The page may be navigating: not found yet.
        .catch(() => null),
    )
    .toBe(clipboardText)
  expect(context.pages()).toHaveLength(pageCount)
})

/**
 * E2E-116: On the options page, a search command with OpenMode SidePanel is
 * not "text selection only": the behavior without a selection can be set to
 * use the clipboard, and it is saved.
 */
test("E2E-116: SidePanel command offers the clipboard without a selection", async ({
  context,
  extensionId,
  getCommands,
  page,
}) => {
  const options = new OptionsPage(context, extensionId, getCommands)
  await options.importSettings({
    ...testSettings,
    shortcuts: {
      shortcuts: [
        {
          id: "slot_1",
          commandId: "13b4e831-7fac-4b72-a1ae-c82655b3819e",
          noSelectionBehavior: "doNothing",
        },
      ],
    },
  })
  await options.close()
  await page.goto(`chrome-extension://${extensionId}/src/options_page.html`)

  // Choose the SidePanel command for the first shortcut.
  const commandTrigger = page.getByTestId(
    TEST_IDS.selectTrigger("shortcuts.shortcuts.0.commandId"),
  )
  // The page renders again once the settings are loaded.
  await page.locator("p.text-lg > span.text-base.truncate").first().waitFor()
  await commandTrigger.click()
  await page.getByTestId(TEST_IDS.selectItem("cmd-test-sidepanel")).click()
  await expect(commandTrigger).toContainText("テストページ (SidePanel)")
  await expect(commandTrigger).not.toContainText("テキスト選択中のみ")

  // The behavior without a selection is offered, and can use the clipboard.
  const behaviorTrigger = page.getByTestId(
    TEST_IDS.selectTrigger("shortcuts.shortcuts.0.noSelectionBehavior"),
  )
  await expect(behaviorTrigger).toBeVisible()
  await behaviorTrigger.click()
  await page.getByTestId(TEST_IDS.selectItem("useClipboard")).click()

  // It is saved after the auto-save debounce.
  const worker = context.serviceWorkers()[0]
  await expect
    .poll(async () => {
      const stored = await worker.evaluate(async () => {
        const result = await chrome.storage.sync.get("4")
        return result["4"] as {
          shortcuts: {
            id: string
            commandId: string
            noSelectionBehavior: string
          }[]
        }
      })
      return stored?.shortcuts?.find((s) => s.id === "slot_1")
    })
    .toEqual(
      expect.objectContaining({
        commandId: "cmd-test-sidepanel",
        noSelectionBehavior: "useClipboard",
      }),
    )
})
