import type { BrowserContext, Page } from "@playwright/test"
import { readFileSync } from "node:fs"
import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage } from "./pages/OptionsPage"
import { attachConsole } from "./utils/logConsole"
import { addFakeAiService, FAKE_AI_SERVICE_ID } from "./utils/aiServices"
import { getSidePanelOptions, waitForSidePanel } from "./utils/sidePanel"

const TEST_PAGE_URL = "https://ujiro99.github.io/selection-command/en/test"

const testSettings = JSON.parse(
  readFileSync(new URL("./data/test-settings.json", import.meta.url), "utf-8"),
)

test.describe("AiPrompt Commands", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.importSettings()
    await optionsPage.close()
  })

  /**
   * E2E-50: Verify that an AiPrompt command with OpenMode Popup opens a popup window.
   */
  test("E2E-50: AiPrompt command opens result in a popup window", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()

    // Open the AI folder (icon-only; find by title attribute)
    await menubar.locator('[title="AI"]').click()

    const [popupPage] = await Promise.all([
      context.waitForEvent("page"),
      page.locator("[role='menuitem'][aria-label='Gemini - 日本語']").click(),
    ])
    await popupPage.waitForLoadState("domcontentloaded")

    // A popup window opened — URL should be a Gemini/AI service URL
    expect(popupPage.url()).not.toBe("")
    expect(popupPage.url()).toMatch(/gemini/)

    // Verify that the prompt text is inserted into the input field of the AI service
    // Gemini may show the prompt more than once (e.g. a hidden heading for
    // screen readers as well): any visible one will do.
    const locator = popupPage
      .locator("text=以下について解説してください。")
      .first()
    await locator.waitFor({ state: "visible", timeout: 5000 })
    expect(await locator.textContent()).toContain(
      "以下について解説してください。",
    )
  })

  /**
   * E2E-51: Verify that an AiPrompt command with OpenMode Tab opens a new tab.
   */
  test("E2E-51: AiPrompt command opens result in a new tab", async ({
    context,
    page,
  }) => {
    attachConsole(page)

    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("//h2[contains(text(), 'Browser')]")
    const menubar = await testPage.getMenuBar()

    await menubar.locator('[title="AI"]').click()

    const [newPage] = await Promise.all([
      context.waitForEvent("page"),
      page
        .locator("[role='menuitem'][aria-label='選択テキストの相互翻訳']")
        .click(),
    ])
    await newPage.waitForLoadState("domcontentloaded")

    expect(newPage.url()).not.toBe("")
    expect(newPage.url()).toMatch(/gemini/)

    // Gemini may show the prompt more than once (e.g. a hidden heading for
    // screen readers as well): any visible one will do.
    const locator = newPage.locator("text=Browser").first()
    await locator.waitFor({ state: "visible", timeout: 5000 })
    expect(await locator.textContent()).toContain("Browser")
  })

  /**
   * E2E-52: Verify that an AiPrompt command with clipboard placeholder opens a popup window.
   */
  test("E2E-52: AiPrompt clipboard placeholder opens a popup window", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])

    const testPage = new TestPage(page)
    await testPage.open()

    // Set clipboard content
    await page.evaluate(() =>
      navigator.clipboard.writeText("test clipboard content"),
    )

    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()

    await menubar.locator('[title="AI"]').click()

    const [popupPage] = await Promise.all([
      context.waitForEvent("page"),
      page
        .locator("[role='menuitem'][aria-label='クリップボード展開テスト']")
        .click(),
    ])
    await popupPage.waitForURL(/gemini/)
    await popupPage.waitForLoadState("domcontentloaded")

    const locator = popupPage.locator("text=test clipboard content").first()
    await locator.waitFor({ state: "visible", timeout: 5000 })
    expect(await locator.textContent()).toContain("test clipboard content")
  })

  /**
   * E2E-53: Verify that an AiPrompt command with OpenMode SidePanel opens the
   * AI service in the side panel of the current tab, with the prompt in it.
   * The side panel is found and read through the Chrome DevTools Protocol.
   */
  test("E2E-53: AiPrompt command opens result in the side panel", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()
    const pageCount = context.pages().length

    await menubar.locator('[title="AI"]').click()
    await page
      .locator("[role='menuitem'][aria-label='ページの概要生成']")
      .click()

    const sidePanel = await waitForSidePanel(context, page, /gemini/)
    const options = await getSidePanelOptions(context, page)
    expect(options.enabled).toBe(true)
    expect(options.path).toMatch(/gemini/)

    // The prompt, with {{Url}} expanded to the current page, is in the AI
    // service shown in the side panel.
    const prompt = "以下のURLのページを日本語で要約してください。"
    // The side panel navigates while the AI service loads, which may fail
    // an evaluation: that counts as not found yet.
    const hasPrompt = () =>
      sidePanel
        .evaluate<boolean>(
          `(() => {
            const text = document.body?.innerText ?? ""
            return text.includes(${JSON.stringify(prompt)}) &&
              text.includes(${JSON.stringify(page.url())})
          })()`,
        )
        .catch(() => false)
    await expect.poll(hasPrompt, { timeout: 15_000 }).toBe(true)
    // It is not shown in a tab or a window.
    expect(context.pages()).toHaveLength(pageCount)
  })
  /**
   * E2E-56: Verify that an AiPrompt command with {{Clipboard}} and OpenMode
   * SidePanel, run from the menu, opens the side panel with the clipboard
   * text in the prompt. Reading the clipboard must not lose the user
   * activation of the click, which opening the side panel needs.
   */
  test("E2E-56: AiPrompt clipboard placeholder in the side panel", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    const options = new OptionsPage(context, extensionId, getCommands)
    await options.importSettings({
      ...testSettings,
      commands: testSettings.commands.map(
        (c: { id: string; aiPromptOption?: object }) =>
          c.id === "cmd-test-ai-clipboard"
            ? {
                ...c,
                aiPromptOption: { ...c.aiPromptOption, openMode: "sidePanel" },
              }
            : c,
      ),
    })
    await options.close()
    await context.grantPermissions(["clipboard-read", "clipboard-write"])

    const testPage = new TestPage(page)
    await testPage.open()
    const clipboardText = "side panel clipboard content"
    await page.evaluate(
      (text) => navigator.clipboard.writeText(text),
      clipboardText,
    )
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()
    const pageCount = context.pages().length

    await menubar.locator('[title="AI"]').click()
    await page
      .locator("[role='menuitem'][aria-label='クリップボード展開テスト']")
      .click()

    const sidePanel = await waitForSidePanel(context, page, /gemini/)
    const sidePanelOptions = await getSidePanelOptions(context, page)
    expect(sidePanelOptions.enabled).toBe(true)

    const prompt = "以下のテキストについて説明してください。"
    const hasPrompt = () =>
      sidePanel
        .evaluate<boolean>(
          `(() => {
            const text = document.body?.innerText ?? ""
            return text.includes(${JSON.stringify(prompt)}) &&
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
 * HTML attachments of AiPrompt commands. The test page is used as a fake AI
 * service (see addFakeAiService), and the attached file is read from its
 * file input.
 */
test.describe("AiPrompt HTML attachments", () => {
  const AI_SERVICE_URL = `${TEST_PAGE_URL}?k=ai-service`

  const importHtmlCommand = async (
    options: OptionsPage,
    id: string,
    prompt: string,
  ) => {
    await options.importSettings({
      ...testSettings,
      commands: [
        ...testSettings.commands,
        {
          id,
          title: id,
          openMode: "aiPrompt",
          parentFolderId: "RootFolder",
          iconUrl: "https://www.google.com/favicon.ico",
          aiPromptOption: {
            serviceId: FAKE_AI_SERVICE_ID,
            openMode: "tab",
            prompt,
          },
        },
      ],
    })
    await options.close()
  }

  /** Runs the command on the selected h2, and returns the attached file. */
  const runAndGetAttachment = async (
    context: BrowserContext,
    page: Page,
    title: string,
  ) => {
    await addFakeAiService(context, AI_SERVICE_URL)
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const selection = await page.evaluate(() =>
      window.getSelection()!.toString().trim(),
    )
    const menubar = await testPage.getMenuBar()
    const [aiPage] = await Promise.all([
      context.waitForEvent("page"),
      menubar.locator(`[role='menuitem'][aria-label='${title}']`).click(),
    ])
    await aiPage.waitForURL(/\?k=ai-service/)

    const readAttachment = () =>
      aiPage
        .evaluate(async () => {
          const input = document.getElementById("fileInput") as HTMLInputElement
          const file = input?.files?.[0]
          return file
            ? { name: file.name, type: file.type, text: await file.text() }
            : null
        })
        .catch(() => null)
    await expect.poll(readAttachment, { timeout: 15_000 }).not.toBeNull()
    const prompt = await aiPage.locator("textarea").first().inputValue()
    return { attachment: (await readAttachment())!, prompt, selection }
  }

  /**
   * E2E-54: {{PageHtml}} attaches the HTML of the whole page as a file.
   */
  test("E2E-54: AiPrompt attaches the page HTML", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    await importHtmlCommand(
      new OptionsPage(context, extensionId, getCommands),
      "AI Page HTML",
      "Summarize this page: {{PageHtml}}",
    )
    const { attachment, prompt } = await runAndGetAttachment(
      context,
      page,
      "AI Page HTML",
    )

    expect(attachment.type).toBe("text/html")
    expect(attachment.name).toMatch(/\.html$/)
    // The whole page: the document with the head and the page's content.
    expect(attachment.text).toMatch(/^<html/)
    expect(attachment.text).toContain("<head")
    expect(attachment.text).toContain("Browser Feature Test")
    expect(attachment.text).toContain("WYSIWYG Editor Test")
    // The prompt is typed, without the placeholder.
    expect(prompt).toContain("Summarize this page:")
    expect(prompt).not.toContain("{{")
  })

  /**
   * E2E-55: {{SelectionHtml}} attaches the HTML of the selected range only.
   */
  test("E2E-55: AiPrompt attaches the selection HTML", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    await importHtmlCommand(
      new OptionsPage(context, extensionId, getCommands),
      "AI Selection HTML",
      "Explain the selection: {{SelectionHtml}}",
    )
    const { attachment, prompt, selection } = await runAndGetAttachment(
      context,
      page,
      "AI Selection HTML",
    )

    expect(selection).not.toBe("")
    expect(attachment.type).toBe("text/html")
    // Only the selected range: the selected text, but not the rest of the page.
    expect(attachment.text).toContain(selection)
    expect(attachment.text).not.toContain("<head")
    expect(attachment.text).not.toContain("WYSIWYG Editor Test")
    expect(prompt).toContain("Explain the selection:")
    expect(prompt).not.toContain("{{")
  })
})
