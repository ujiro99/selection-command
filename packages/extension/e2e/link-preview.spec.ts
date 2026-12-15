import type { Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { APP_ID } from "../src/const"
import { TestPage } from "./pages/TestPage"
import { OptionsPage } from "./pages/OptionsPage"
import { attachConsole } from "./utils/logConsole"
import { getSidePanelOptions, waitForSidePanel } from "./utils/sidePanel"
import {
  DRAG_OPEN_MODE,
  LINK_COMMAND_ENABLED,
  LINK_COMMAND_STARTUP_METHOD,
} from "../src/const"

const TEST_PAGE_URL = "https://ujiro99.github.io/selection-command/en/test"

// How long to wait to make sure that no preview opens.
const NO_PREVIEW_WAIT = 1_500

test.describe("Link Preview", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.importSettings()
    await optionsPage.close()
  })

  /**
   * E2E-60: Verify that Shift+click on a link opens a link preview popup.
   * test-settings have linkCommand.enabled="Enable", method="keyboard" (Shift).
   */
  test("E2E-60: link preview opens on Shift + click", async ({
    context,
    page,
  }) => {
    attachConsole(page)

    const testPage = new TestPage(page)
    await testPage.open()

    const link = page.locator("a[href]").first()
    await expect(link).toBeVisible()
    const href = await link.getAttribute("href")
    expect(href).toBeTruthy()

    // Native Shift+click after the React side is ready
    const [previewPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      await link.click({
        modifiers: ["Shift"],
      }),
    ])

    await previewPage.waitForLoadState("domcontentloaded")

    expect(previewPage.url()).not.toBe("")
    expect(previewPage.url()).not.toContain("about:blank")
  })

  /**
   * E2E-61: Drag-based link preview.
   * test-settings have linkCommand.enabled="Enable", openMode="previewPopup".
   * Changes startupMethod to "drag" and simulates a drag >threshold pixels.
   */
  test("E2E-61: link preview opens on drag", async ({
    context,
    getUserSettings,
    setUserSettings,
    page,
  }) => {
    attachConsole(page)

    const currentSettings = await getUserSettings()
    const threshold =
      currentSettings.linkCommand?.startupMethod?.threshold ?? 150

    await setUserSettings({
      linkCommand: {
        ...currentSettings.linkCommand,
        startupMethod: {
          ...currentSettings.linkCommand?.startupMethod,
          method: LINK_COMMAND_STARTUP_METHOD.DRAG,
        },
      },
    })

    const testPage = new TestPage(page)
    await testPage.open()

    const link = page.locator("a[href]").first()
    await expect(link).toBeVisible()

    const box = await link.boundingBox()
    expect(box).toBeTruthy()
    const x = box!.x + box!.width / 2
    const y = box!.y + box!.height / 2

    const [previewPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      (async () => {
        await page.mouse.move(x, y)
        await page.mouse.down()
        // Drag further than threshold to activate link preview
        await page.mouse.move(x, y + threshold + 50, { steps: 10 })
        await page.mouse.up()
      })(),
    ])

    await previewPage.waitForLoadState("domcontentloaded")
    expect(previewPage.url()).not.toBe("")
    expect(previewPage.url()).not.toContain("about:blank")
  })

  /**
   * E2E-62: Long-press link preview.
   * Changes startupMethod to "leftClickHold" and holds mouse button for
   * leftClickHoldParam ms to trigger link preview.
   */
  test("E2E-62: link preview opens on left-click long press", async ({
    context,
    getUserSettings,
    setUserSettings,
    page,
  }) => {
    attachConsole(page)

    const currentSettings = await getUserSettings()
    const holdDuration =
      currentSettings.linkCommand?.startupMethod?.leftClickHoldParam ?? 300

    await setUserSettings({
      linkCommand: {
        ...currentSettings.linkCommand,
        startupMethod: {
          ...currentSettings.linkCommand?.startupMethod,
          method: LINK_COMMAND_STARTUP_METHOD.LEFT_CLICK_HOLD,
        },
      },
    })

    const testPage = new TestPage(page)
    await testPage.open()

    const link = page.locator("a[href]").first()
    await expect(link).toBeVisible()

    const box = await link.boundingBox()
    expect(box).toBeTruthy()
    const x = box!.x + box!.width / 2
    const y = box!.y + box!.height / 2

    const [previewPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 8000 }),
      (async () => {
        await page.mouse.move(x, y)
        await page.mouse.down()
        // Hold longer than leftClickHoldParam to trigger link preview
        await page.waitForTimeout(holdDuration + 100)
        await page.mouse.up()
      })(),
    ])

    await previewPage.waitForLoadState("domcontentloaded")
    expect(previewPage.url()).not.toBe("")
    expect(previewPage.url()).not.toContain("about:blank")
  })

  /**
   * E2E-63: Image download link preview.
   * Injects an image download link into the test page and verifies that
   * Shift+click opens a link preview popup for the image URL.
   */
  test("E2E-63: link preview works for image download links", async ({
    context,
    page,
  }) => {
    attachConsole(page)

    const testPage = new TestPage(page)
    await testPage.open()

    // Inject an image download link at a fixed position so it is always visible
    await page.evaluate(() => {
      const a = document.createElement("a")
      a.href =
        "https://ujiro99.github.io/selection-command/chrome_web_store.png"
      a.download = "chrome_web_store.png"
      a.textContent = "Download Image"
      a.style.cssText =
        "display:block; position:fixed; top:10px; left:10px; z-index:9999;"
      document.body.prepend(a)
    })

    const link = page.locator("a[download='chrome_web_store.png']")
    await expect(link).toBeVisible()

    const [previewPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      await link.click({ modifiers: ["Shift"] }),
    ])

    await previewPage.waitForLoadState("domcontentloaded")
    expect(previewPage.url()).not.toBe("")
    expect(previewPage.url()).not.toContain("about:blank")
    expect(previewPage.url()).toContain("chrome_web_store.png")
  })

  /**
   * E2E-64: Verify that a link preview with OpenMode Window opens a new window.
   */
  test("E2E-64: link preview opens in a window when OpenMode is Window", async ({
    context,
    extensionId,
    getCommands,
    isAllWindowsNormal,
    page,
  }) => {
    attachConsole(page)

    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.setLinkCommandOpenMode(DRAG_OPEN_MODE.PREVIEW_WINDOW)
    await optionsPage.close()

    const testPage = new TestPage(page)
    await testPage.open()

    const link = page.locator("a[href]").first()
    await expect(link).toBeVisible()

    const [previewPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      await link.click({
        modifiers: ["Shift"],
        delay: 50,
      }),
    ])

    await previewPage.waitForLoadState("domcontentloaded")
    expect(previewPage.url()).not.toBe("")
    expect(await isAllWindowsNormal()).toBeTruthy()
  })

  /**
   * E2E-65: Verify that a link preview with OpenMode SidePanel shows the link
   * in the side panel of the current tab.
   * The side panel is found and read through the Chrome DevTools Protocol.
   */
  test("E2E-65: link preview opens in side panel", async ({
    context,
    extensionId,
    getCommands,
    page,
  }) => {
    attachConsole(page)

    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.open()
    await optionsPage.setLinkCommandOpenMode(DRAG_OPEN_MODE.PREVIEW_SIDE_PANEL)
    await optionsPage.close()

    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.addLinks([`${TEST_PAGE_URL}?k=preview-sp`])
    const pageCount = context.pages().length

    await page.locator("#e2e-link-0").click({ modifiers: ["Shift"], delay: 50 })

    // The link is shown in the side panel of the current tab...
    const sidePanel = await waitForSidePanel(context, page, /\?k=preview-sp/)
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
      .toBe("preview-sp")
    // ...not in a tab or a window.
    expect(context.pages()).toHaveLength(pageCount)
  })

  /**
   * E2E-66: Drag distance threshold for link preview.
   * Sets threshold=50 and verifies:
   *   - drag < threshold → no preview opens
   *   - drag > threshold → preview opens
   */
  test("E2E-66: link preview activates only when drag distance >= 50px", async ({
    context,
    getUserSettings,
    setUserSettings,
    page,
  }) => {
    attachConsole(page)

    const threshold = 50

    const currentSettings = await getUserSettings()
    await setUserSettings({
      linkCommand: {
        ...currentSettings.linkCommand,
        startupMethod: {
          ...currentSettings.linkCommand?.startupMethod,
          method: LINK_COMMAND_STARTUP_METHOD.DRAG,
          threshold,
        },
      },
    })

    const testPage = new TestPage(page)
    await testPage.open()

    const link = page.locator("a[href]").first()
    await expect(link).toBeVisible()

    const box = await link.boundingBox()
    expect(box).toBeTruthy()
    const x = box!.x + box!.width / 2
    const y = box!.y + box!.height / 2

    // --- Negative: drag below threshold should NOT open a preview ---
    const pageCountBefore = context.pages().length

    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + threshold - 10, { steps: 5 })
    await page.mouse.up()

    // Wait briefly to confirm no popup appeared
    await page.waitForTimeout(500)
    expect(context.pages()).toHaveLength(pageCountBefore)

    // --- Positive: drag above threshold SHOULD open a preview ---
    const [previewPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      (async () => {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x, y + threshold + 10, { steps: 5 })
        await page.mouse.up()
      })(),
    ])

    await previewPage.waitForLoadState("domcontentloaded")
    expect(previewPage.url()).not.toBe("")
    expect(previewPage.url()).not.toContain("about:blank")
  })

  /**
   * E2E-67: Verify that the link preview does not work when it is disabled.
   * The drag startup is used: a Shift + click opens a window by itself.
   */
  test("E2E-67: link preview does not open when disabled", async ({
    context,
    getUserSettings,
    setUserSettings,
    page,
  }) => {
    attachConsole(page)
    const current = await getUserSettings()
    const threshold = current.linkCommand?.startupMethod?.threshold ?? 150
    await setUserSettings({
      linkCommand: {
        ...current.linkCommand,
        enabled: LINK_COMMAND_ENABLED.DISABLE,
        startupMethod: {
          ...current.linkCommand?.startupMethod,
          method: LINK_COMMAND_STARTUP_METHOD.DRAG,
        },
      },
    })

    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.addLinks([`${TEST_PAGE_URL}?k=disabled`])
    const box = (await page.locator("#e2e-link-0").boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2

    const opened: Page[] = []
    context.on("page", (p) => opened.push(p))

    // The same drag that opens a preview in E2E-61.
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + threshold + 50, { steps: 10 })
    await page.mouse.up()

    await page.waitForTimeout(NO_PREVIEW_WAIT)
    expect(opened.map((p) => p.url())).toEqual([])
  })

  /**
   * E2E-68: Verify that the progress indicator shown while dragging a link
   * is hidden when "show indicator" is off. It is checked with the setting on
   * first, so that the indicator is known to be found.
   */
  test("E2E-68: indicator is hidden when show indicator is off", async ({
    getUserSettings,
    setUserSettings,
    page,
  }) => {
    attachConsole(page)
    const current = await getUserSettings()
    const testPage = new TestPage(page)

    for (const [showIndicator, opacity] of [
      [true, "1"],
      [false, "0"],
    ] as const) {
      await setUserSettings({
        linkCommand: {
          ...current.linkCommand,
          showIndicator,
          startupMethod: {
            ...current.linkCommand?.startupMethod,
            method: LINK_COMMAND_STARTUP_METHOD.DRAG,
          },
        },
      })
      await testPage.open()
      // A link within the page: releasing the drag may follow the link, which
      // must not navigate away while the next round opens the page.
      await testPage.addLinks([`${TEST_PAGE_URL}#indicator`])
      const box = (await page.locator("#e2e-link-0").boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2

      // Drag past the distance that shows the indicator (20px), but not as
      // far as the threshold that opens the preview.
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x, y + 60, { steps: 5 })

      // The ring of the progress indicator, in the extension's shadow root.
      const indicator = page
        .locator(`#${APP_ID} svg[viewBox="0 0 140 140"]`)
        .locator("..")
      await expect(indicator).toHaveCSS("opacity", opacity)

      // Back to the start, so that the preview does not open.
      await page.mouse.move(x, y, { steps: 5 })
      await page.mouse.up()
    }
  })

  /**
   * E2E-69: Verify that a plain click on a link still follows the link when
   * the link preview is enabled, with each startup method.
   */
  test("E2E-69: plain link click still works with link preview enabled", async ({
    context,
    getUserSettings,
    setUserSettings,
    page,
  }) => {
    attachConsole(page)
    const current = await getUserSettings()
    const testPage = new TestPage(page)
    // Pages that open, other than the link in the same tab: checked once at
    // the end, after a wait for a preview to appear.
    const opened: string[] = []
    context.on("page", (p) => opened.push(p.url()))

    for (const method of [
      LINK_COMMAND_STARTUP_METHOD.KEYBOARD,
      LINK_COMMAND_STARTUP_METHOD.DRAG,
      LINK_COMMAND_STARTUP_METHOD.LEFT_CLICK_HOLD,
    ]) {
      await setUserSettings({
        linkCommand: {
          ...current.linkCommand,
          enabled: LINK_COMMAND_ENABLED.ENABLE,
          startupMethod: { ...current.linkCommand?.startupMethod, method },
        },
      })
      await testPage.open()
      const target = `${TEST_PAGE_URL}?k=plain-${method}`
      await testPage.addLinks([target])

      await page.locator("#e2e-link-0").click()

      // The link opens in the same tab.
      await expect(page, `startup method: ${method}`).toHaveURL(target)
    }
    // No preview opens.
    await page.waitForTimeout(NO_PREVIEW_WAIT)
    expect(opened).toEqual([])
  })
})
