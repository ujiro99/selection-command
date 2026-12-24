import type { Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage, TEXT_STYLE_SETTINGS_PATH } from "./pages/OptionsPage"
import { pipText, waitForHoverWindow } from "./utils/hoverWindow"

/** The "Get Styles" command defined in text-style-settings.json. */
const TEXT_STYLE_COMMAND_ID = "hc-text-style"

/**
 * A page with text in two styles, served by the test itself. A generic
 * family is used, which every environment has, so that the active font
 * found on the canvas is the same everywhere.
 */
const STYLE_PAGE_URL =
  "https://ujiro99.github.io/selection-command/en/e2e-text-styles"
const STYLE_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Text styles</title></head>
  <body>
    <h1 style="font-family: monospace; font-size: 32px">Big title</h1>
    <p style="font-family: serif; font-size: 14px; color: rgb(255, 0, 0)">Body text</p>
    <div>
      <p>Before the field</p>
      <textarea style="font-family: monospace; font-size: 20px">Field text</textarea>
    </div>
  </body>
</html>`

test.describe("Get Styles as a hover card", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    await context.route(STYLE_PAGE_URL, (route) =>
      route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: STYLE_PAGE_HTML,
      }),
    )
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings(TEXT_STYLE_SETTINGS_PATH)
    await optionsPage.close()
  })

  const openMenu = async (page: Page, selector: string) => {
    const testPage = new TestPage(page)
    await testPage.open(STYLE_PAGE_URL)
    await testPage.selectText(selector)
    const menubar = await testPage.getMenuBar()
    await expect(menubar).toBeVisible()
    return menubar.locator(`[data-command-id="${TEXT_STYLE_COMMAND_ID}"]`)
  }

  /**
   * E2E-155: The menu item shows the font and its size, without hovering.
   */
  test("E2E-155: the menu item shows the font summary", async ({ page }) => {
    const item = await openMenu(page, "h1")
    await expect(item).toBeEnabled()
    await expect(item).toHaveText("monospace · 32px")
  })

  /**
   * E2E-156: The hover window shows the styles of the selected text, and in
   * Picture-in-Picture it shows those of each text selected later.
   */
  test("E2E-156: the hover window and picture-in-picture show the styles", async ({
    context,
    page,
  }) => {
    const item = await openMenu(page, "h1")
    await expect(item).toHaveText("monospace · 32px")
    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened
    const main = hoverWindow.locator("main")
    await expect(main.getByText("Font Size")).toBeVisible()
    await expect(main.getByText("32px", { exact: true })).toBeVisible()
    await expect(
      main.getByRole("button", { name: /^(コピー|Copy)$/ }),
    ).toBeVisible()

    await hoverWindow
      .getByRole("button", { name: /^(最前面に表示|Keep on top)$/ })
      .click()
    await expect.poll(() => pipText(hoverWindow)).toContain("32px")

    // Another text selected on the page shows its styles in the PiP window.
    await page.bringToFront()
    await page.mouse.move(1, 1)
    await new TestPage(page).selectText("p")
    await expect.poll(() => pipText(hoverWindow)).toContain("14px")
    expect(await pipText(hoverWindow)).toContain("rgb(255, 0, 0)")
  })

  /**
   * E2E-157: The styles of a text field are shown when its text is selected
   * and the menu item is clicked. The click moves the focus to the menu, and
   * the selection then starts between the children of the field's parent.
   */
  test("E2E-157: clicking the item shows the styles of the text field", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open(STYLE_PAGE_URL)
    // A real double click selects a word in the field and shows the menu.
    await page.locator("textarea").dblclick({ position: { x: 10, y: 10 } })
    const menubar = await testPage.getMenuBar()
    await expect(menubar).toBeVisible()
    const item = menubar.locator(`[data-command-id="${TEXT_STYLE_COMMAND_ID}"]`)
    await expect(item).toHaveText("monospace · 20px")

    const opened = waitForHoverWindow(context)
    await item.click()
    const main = (await opened).locator("main")
    await expect(main.getByText("Font Size")).toBeVisible()
    // Not the 16px of the body, which is outside the field.
    await expect(main.getByText("20px", { exact: true })).toBeVisible()
  })
})
