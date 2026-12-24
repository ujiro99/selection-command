import type { BrowserContext, Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage, CURRENCY_SETTINGS_PATH } from "./pages/OptionsPage"

/** The currency command defined in currency-settings.json (into JPY). */
const CURRENCY_COMMAND_ID = "hc-currency"
const HOVER_WINDOW_URL = "hover_card_window.html"

/**
 * A page with prices, served by the test itself. The British page tells
 * nothing about "$", but "£" and "€" name one currency each.
 */
const PRICE_PAGE_URL =
  "https://ujiro99.github.io/selection-command/en/e2e-prices"
const PRICE_PAGE_HTML = `<!DOCTYPE html>
<html lang="en-GB">
  <head><meta charset="utf-8" /><title>Prices</title></head>
  <body>
    <h1>£44.99</h1>
    <h2>Hello world</h2>
    <h3>€12.50</h3>
  </body>
</html>`

// The rates are fetched on the first use, from the network.
const RESULT_TIMEOUT = 15_000

/** The converted amount, in the UI language (Japanese locally, English in CI). */
const CONVERTED_YEN = /^≈ [¥￥][\d,]+$/

const waitForHoverWindow = (context: BrowserContext): Promise<Page> =>
  context.waitForEvent("page", {
    predicate: (p) => p.url().includes(HOVER_WINDOW_URL),
    timeout: 5_000,
  })

/** Text shown in the Picture-in-Picture window of the hover window. */
const pipText = (hoverWindow: Page) =>
  hoverWindow
    .evaluate(
      () =>
        (
          globalThis as typeof globalThis & {
            documentPictureInPicture?: { window: Window | null }
          }
        ).documentPictureInPicture?.window?.document.body.innerText ?? "",
    )
    .catch(() => "")

test.describe("Currency conversion", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    await context.route(PRICE_PAGE_URL, (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body: PRICE_PAGE_HTML }),
    )
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings(CURRENCY_SETTINGS_PATH)
    await optionsPage.close()
  })

  const openMenu = async (page: Page, selector: string) => {
    const testPage = new TestPage(page)
    await testPage.open(PRICE_PAGE_URL)
    await testPage.selectText(selector)
    const menubar = await testPage.getMenuBar()
    await expect(menubar).toBeVisible()
    return menubar.locator(`[data-command-id="${CURRENCY_COMMAND_ID}"]`)
  }

  /**
   * E2E-152: The menu item shows the selected amount converted into the
   * target currency, without hovering.
   */
  test("E2E-152: the menu item shows the converted amount", async ({
    page,
  }) => {
    const item = await openMenu(page, "h1")
    await expect(item).toBeEnabled()
    await expect(item).toHaveText(CONVERTED_YEN, { timeout: RESULT_TIMEOUT })
  })

  /**
   * E2E-153: The menu item is disabled when the selection has no amount.
   */
  test("E2E-153: the menu item is disabled without an amount", async ({
    page,
  }) => {
    const item = await openMenu(page, "h2")
    await expect(item).toBeDisabled()
  })

  /**
   * E2E-154: The hover window shows the conversion and its rate, and copies
   * the amount. In Picture-in-Picture it converts each amount selected later.
   */
  test("E2E-154: the hover window and picture-in-picture show the conversion", async ({
    context,
    page,
  }) => {
    const item = await openMenu(page, "h1")
    await expect(item).toHaveText(CONVERTED_YEN, { timeout: RESULT_TIMEOUT })
    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened
    const main = hoverWindow.locator("main")
    await expect(main.getByText("1 GBP =")).toBeVisible({
      timeout: RESULT_TIMEOUT,
    })
    await expect(main.getByText(CONVERTED_YEN)).toBeVisible()

    // The button tells "copied" only once the clipboard is written.
    await main
      .getByRole("button", {
        name: /^(換算後の金額をコピー|Copy the converted amount)$/,
      })
      .click()
    await expect(
      main.getByRole("button", { name: /^(コピーしました|Copied)$/ }),
    ).toBeVisible()

    await hoverWindow
      .getByRole("button", { name: /^(最前面に表示|Keep on top)$/ })
      .click()
    await expect.poll(() => pipText(hoverWindow)).toContain("1 GBP =")

    // Another amount selected on the page is converted in the PiP window.
    await page.bringToFront()
    await page.mouse.move(1, 1)
    await new TestPage(page).selectText("h3")
    await expect
      .poll(() => pipText(hoverWindow), { timeout: RESULT_TIMEOUT })
      .toContain("1 EUR =")
  })
})
