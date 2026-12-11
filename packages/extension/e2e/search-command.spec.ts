import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage } from "./pages/OptionsPage"
import { getTabWindowInfo } from "./utils/windows"
import { getSidePanelOptions, waitForSidePanel } from "./utils/sidePanel"

test.describe("Search Command", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    // Import test settings to ensure the first menu item is a Testpage command.
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.importSettings()
    await optionsPage.close()
  })

  test("E2E-20: executing a command from the popup menu performs search on test page in a popup window", async ({
    context,
    page,
  }) => {
    // Arrange: Open the test page and select text to show the popup menu.
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()

    // Act: Wait for a new popup window to be created when the button is clicked.
    const [popupPage] = await Promise.all([
      context.waitForEvent("page"),
      menubar
        .locator("[role='menuitem'][aria-label='テストページ検索']")
        .click(),
    ])
    await popupPage.waitForLoadState("domcontentloaded")

    // Assert: the result is shown in a window of type "popup".
    expect(popupPage.url()).toContain("?k=Browser")
    const result = await getTabWindowInfo(context, popupPage)
    expect(result.windowType).toBe("popup")
  })

  /**
   * E2E-21: Verify that a search command with OpenMode Tab opens a new tab.
   */
  test("E2E-21: search command opens result in a new tab", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()

    const [newPage] = await Promise.all([
      context.waitForEvent("page"),
      menubar.locator("[role='menuitem'][aria-label='en to ja']").click(),
    ])
    await newPage.waitForLoadState("domcontentloaded")

    // The new page should be an active tab of the source window, not a
    // popup or another window.
    expect(newPage.url()).toContain("translate.google")
    const source = await getTabWindowInfo(context, page)
    const result = await getTabWindowInfo(context, newPage)
    expect(result.windowType).toBe("normal")
    expect(result.windowId).toBe(source.windowId)
    expect(result.active).toBe(true)
  })

  /**
   * E2E-22: Verify that a search command with OpenMode Window opens a new window.
   */
  test("E2E-22: search command opens result in a new window", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()

    const [newPage] = await Promise.all([
      context.waitForEvent("page"),
      menubar
        .locator("[role='menuitem'][aria-label='テストページ (Window)']")
        .click(),
    ])
    await newPage.waitForLoadState("domcontentloaded")
    expect(newPage.url()).toContain("ujiro99.github.io/selection-command")

    // The result is shown in a new window of type "normal", not in a tab of
    // the source window.
    const source = await getTabWindowInfo(context, page)
    const result = await getTabWindowInfo(context, newPage)
    expect(result.windowType).toBe("normal")
    expect(result.windowId).not.toBe(source.windowId)
  })

  /**
   * E2E-23: Verify that a search command with OpenMode SidePanel shows the
   * result in the side panel of the current tab.
   * Playwright does not expose the side panel as a page, so it is found and
   * read through the Chrome DevTools Protocol.
   */
  test("E2E-23: search command opens result in side panel", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const menubar = await testPage.getMenuBar()
    const pageCount = context.pages().length

    await menubar
      .locator("[role='menuitem'][aria-label='テストページ (SidePanel)']")
      .click()

    // The result is shown in the side panel of the current tab...
    const sidePanel = await waitForSidePanel(context, page, /\?k=Browser/)
    const options = await getSidePanelOptions(context, page)
    expect(options.enabled).toBe(true)
    expect(options.path).toBe(sidePanel.url)
    await expect
      .poll(() =>
        sidePanel
          .evaluate<string | null>(
            "document.querySelector('[data-testid=searchQuery]')?.textContent ?? null",
          )
          // The page may be navigating: not found yet.
          .catch(() => null),
      )
      .toBe("Browser")
    // ...not in a tab or a window.
    expect(context.pages()).toHaveLength(pageCount)
  })

  /**
   * E2E-24: Verify that a command with no folder is displayed directly in the popup menu.
   */
  test("E2E-24: root-level command is visible directly in the popup menu", async ({
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText()
    const menubar = await testPage.getMenuBar()

    // "テストページ検索" is at RootFolder — visible without opening any folder
    await expect(
      menubar.locator("[role='menuitem'][aria-label='テストページ検索']"),
    ).toBeVisible()
  })

  /**
   * E2E-25: Verify that a command inside a folder appears after clicking the folder.
   */
  test("E2E-25: command in a folder is visible after expanding the folder", async ({
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText()
    const menubar = await testPage.getMenuBar()

    // Open the Work folder
    await menubar
      .locator('[role="menuitem"][aria-haspopup="menu"]', { hasText: "Work" })
      .hover()

    // Drive and "en to ja" are inside Work folder
    await expect(
      page.locator("[role='menuitem'][aria-label='Drive']"),
    ).toBeVisible()
  })

  /**
   * E2E-26: Verify that a command in a nested folder (AI → Lang) is visible after
   * expanding both folders.
   */
  test("E2E-26: command in a nested folder (AI → Lang) is visible", async ({
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText()
    const menubar = await testPage.getMenuBar()

    // Open the AI folder (icon-only, identified by role + title attribute)
    await menubar
      .locator('[role="menuitem"][aria-haspopup="menu"][title="AI"]')
      .hover()

    // Open the Lang sub-folder
    await page
      .locator('[role="menuitem"][aria-haspopup="menu"]', { hasText: "Lang" })
      .hover()

    // DeepL is inside Lang folder
    await expect(
      page.locator("[role='menuitem'][aria-label='DeepL']"),
    ).toBeVisible()
  })
})
