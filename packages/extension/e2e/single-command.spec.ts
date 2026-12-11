import type { Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage } from "./pages/OptionsPage"
import { getTabWindowInfo } from "./utils/windows"

const TEST_PAGE_URL = "https://ujiro99.github.io/selection-command/en/test"

test.describe("Single Function Commands", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.importSettings()
    await optionsPage.close()
  })

  /**
   * E2E-30: Verify that the Copy Text command copies the selected text to the clipboard.
   */
  test("E2E-30: copy text command copies selected text to clipboard", async ({
    page,
    context,
  }) => {
    // Arrange: open the test page, grant clipboard permissions, and select text
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("h2")
    const selectedText = await page.evaluate(
      () => window.getSelection()?.toString() ?? "",
    )
    expect(selectedText.length).toBeGreaterThan(1)

    // Act: click the "テキストコピー" menu item
    const menubar = await testPage.getMenuBar()
    await menubar
      .locator("[role='menuitem'][aria-label='テキストコピー']")
      .click()
    await page.waitForTimeout(100)

    // Assert: clipboard content matches the selected text
    const clipboardText = await page.evaluate(async () => {
      try {
        return await navigator.clipboard.readText()
      } catch {
        return null
      }
    })
    expect(clipboardText).toBe(selectedText)
  })

  /**
   * E2E-31: Verify that the Link Popup command opens each of the selected
   * links in its own popup window.
   */
  test("E2E-31: link popup command opens each selected link in a popup window", async ({
    page,
    context,
  }) => {
    // Arrange: the test page has only one link, so add several links and
    // select all of them.
    const testPage = new TestPage(page)
    await testPage.open()
    const linkUrls = ["link-1", "link-2", "link-3"].map(
      (k) => `${TEST_PAGE_URL}?k=${k}`,
    )
    await page.evaluate((urls) => {
      const container = document.createElement("p")
      container.id = "e2e-links"
      urls.forEach((url, i) => {
        const a = document.createElement("a")
        a.id = `e2e-link-${i}`
        a.href = url
        a.textContent = `Link ${i + 1}`
        container.append(a, " ")
      })
      document.querySelector("h2")!.after(container)
    }, linkUrls)
    await testPage.selectRange(
      "#e2e-link-0",
      `#e2e-link-${linkUrls.length - 1}`,
    )

    const opened: Page[] = []
    context.on("page", (p) => opened.push(p))

    // Act
    const menubar = await testPage.getMenuBar()
    await menubar
      .locator("[role='menuitem'][aria-label='リンクポップアップ']")
      .click()

    // Assert: one popup window per link, each showing its link.
    await expect
      .poll(() => opened.length, { timeout: 10_000 })
      .toBe(linkUrls.length)
    for (const p of opened) {
      await p.waitForURL(/\?k=link-\d/)
    }
    expect(opened.map((p) => p.url()).sort()).toEqual([...linkUrls].sort())
    for (const p of opened) {
      const info = await getTabWindowInfo(context, p)
      expect(info.windowType).toBe("popup")
    }
  })
})
