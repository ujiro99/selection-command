import type { BrowserContext, Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage, HOVER_CARD_SETTINGS_PATH } from "./pages/OptionsPage"

/** The hover card command defined in hover-card-settings.json. */
const HOVER_CARD_COMMAND_ID = "hc-translate"
const HOVER_WINDOW_URL = "hover_card_window.html"

// The menu item's show delay (400ms) and the hide grace period (500ms),
// with room for the window to open and close.
const SHOW_TIMEOUT = 5_000
const HIDE_TIMEOUT = 5_000

const waitForHoverWindow = (context: BrowserContext): Promise<Page> =>
  context.waitForEvent("page", {
    predicate: (p) => p.url().includes(HOVER_WINDOW_URL),
    timeout: SHOW_TIMEOUT,
  })

test.describe("Hover card window", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings(HOVER_CARD_SETTINGS_PATH)
    await optionsPage.close()
  })

  const openMenu = async (page: Page) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText()
    const menubar = await testPage.getMenuBar()
    await expect(menubar).toBeVisible()
    return {
      testPage,
      menubar,
      item: menubar.locator(`[data-command-id="${HOVER_CARD_COMMAND_ID}"]`),
    }
  }

  /**
   * E2E-127: Hovering a hover card command opens its window, and the menu
   * stays open while the window is shown.
   */
  test("E2E-127: hovering the item opens the hover window", async ({
    context,
    page,
  }) => {
    const { menubar, item } = await openMenu(page)
    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened

    await expect(hoverWindow.locator("main")).toBeVisible()
    await expect(menubar).toBeVisible()
  })

  /**
   * E2E-128: The window hides once the pointer leaves the item, unless the
   * pointer enters the window.
   */
  test("E2E-128: leaving the item hides the hover window", async ({
    context,
    page,
  }) => {
    const { item } = await openMenu(page)
    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened

    const closed = hoverWindow.waitForEvent("close", { timeout: HIDE_TIMEOUT })
    await page.mouse.move(1, 1)
    await closed
  })

  /**
   * E2E-129: A click pins the window: it stays when the pointer leaves the
   * item, and closes when the selection changes.
   */
  test("E2E-129: a click pins the hover window until the selection changes", async ({
    context,
    page,
  }) => {
    const { testPage, item } = await openMenu(page)
    const opened = waitForHoverWindow(context)
    await item.click()
    const hoverWindow = await opened

    await page.mouse.move(1, 1)
    // Longer than the hide grace period.
    await page.waitForTimeout(1_500)
    expect(hoverWindow.isClosed()).toBe(false)

    const closed = hoverWindow.waitForEvent("close", { timeout: HIDE_TIMEOUT })
    await testPage.selectText("h3", false)
    await closed
  })

  /**
   * E2E-130: Enter on the focused item opens and pins the window, and Esc
   * on the page closes the window and the menu.
   */
  test("E2E-130: Esc closes the pinned hover window and the menu", async ({
    context,
    page,
  }) => {
    const { menubar, item } = await openMenu(page)
    await item.focus()
    const opened = waitForHoverWindow(context)
    await page.keyboard.press("Enter")
    const hoverWindow = await opened

    const closed = hoverWindow.waitForEvent("close", { timeout: HIDE_TIMEOUT })
    await page.bringToFront()
    await page.keyboard.press("Escape")
    await closed
    await expect(menubar).toBeHidden()
  })

  /**
   * E2E-131: A hover card command inside a folder keeps the folder open
   * while its window is shown: the pointer leaves the folder, and the page,
   * on the way to the window.
   */
  test("E2E-131: the folder of a hover card command stays open while its window is shown", async ({
    context,
    page,
  }) => {
    const { menubar } = await openMenu(page)
    await menubar
      .locator('[role="menuitem"][aria-haspopup="menu"]', {
        hasText: "Translate Folder",
      })
      .hover()
    const item = page.locator('[data-command-id="hc-translate-in-folder"]')
    await expect(item).toBeVisible()

    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened

    // The pointer enters the window, and leaves the page: the page sees it
    // leave with no element to go to.
    await expect(hoverWindow.locator("main")).toBeVisible()
    await hoverWindow.mouse.move(10, 10)
    await hoverWindow.mouse.move(20, 20)
    await item.evaluate((el) =>
      el.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          composed: true,
          relatedTarget: null,
        }),
      ),
    )
    // Longer than the hide grace period.
    await page.waitForTimeout(1_500)
    expect(hoverWindow.isClosed()).toBe(false)
    await expect(item).toBeVisible()
  })
})
