import type { BrowserContext, Locator, Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { OptionsPage, HOVER_CARD_SETTINGS_PATH } from "./pages/OptionsPage"
import { pipText, waitForHoverWindow } from "./utils/hoverWindow"
import { getTabWindowInfo, simulateWindowFocus } from "./utils/windows"

/** The hover card command defined in hover-card-settings.json. */
const HOVER_CARD_COMMAND_ID = "hc-translate"
const TEST_PAGE_URL = "https://ujiro99.github.io/selection-command/en/test"

// The menu item's show delay (400ms) and the hide grace period (500ms),
// with room for the window to open and close.
const SHOW_TIMEOUT = 5_000
const HIDE_TIMEOUT = 5_000

/**
 * Chrome's on-device translation model cannot be downloaded in headless
 * Chrome, so the Translator API is replaced with a fake one that returns
 * "[<target>] <text>", and records the calls in __e2eTranslateCalls.
 */
const installFakeTranslator = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    const calls: { text: string; source: string; target: string }[] = []
    const fakeTranslator = {
      availability: async () => "available",
      create: async ({
        sourceLanguage,
        targetLanguage,
      }: {
        sourceLanguage: string
        targetLanguage: string
      }) => ({
        translate: async (text: string) => {
          calls.push({ text, source: sourceLanguage, target: targetLanguage })
          return `[${targetLanguage}] ${text}`
        },
        destroy: () => {},
      }),
    }
    Object.defineProperty(globalThis, "Translator", {
      value: fakeTranslator,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(globalThis, "__e2eTranslateCalls", {
      value: calls,
      configurable: true,
    })
  })
}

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
    // A small move within the item must keep the original window open past
    // the 500 ms hide delay, even if another window would reopen afterward.
    const box = await item.boundingBox()
    if (!box) throw new Error("Hover item disappeared")
    await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2)
    await page.waitForTimeout(1_000)
    expect(hoverWindow.isClosed()).toBe(false)
    await expect(menubar).toBeVisible()
  })

  test("E2E-127-a: saves the last drag size even if the hover window closes before commit", async ({
    context,
    page,
    getCommands,
  }) => {
    const { item } = await openMenu(page)
    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened
    await expect(hoverWindow.locator("main")).toBeVisible()

    // Simulate live resize events without a committed chrome.windows bounds change.
    await hoverWindow.evaluate(() => {
      for (const width of [510, 530, 550]) {
        Object.defineProperty(window, "outerWidth", {
          value: width,
          configurable: true,
        })
        Object.defineProperty(window, "outerHeight", {
          value: 380,
          configurable: true,
        })
        window.dispatchEvent(new Event("resize"))
      }
    })
    await hoverWindow.close()
    await expect
      .poll(
        async () =>
          (await getCommands()).find(
            (command) => command.id === HOVER_CARD_COMMAND_ID,
          )?.popupOption,
      )
      .toMatchObject({ width: 550, height: 380 })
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
   * E2E-129: A click opens the window at once, without the hover delay, and
   * it hides as on hover when the pointer leaves.
   */
  test("E2E-129: a click opens the hover window, which hides when the pointer leaves", async ({
    context,
    page,
  }) => {
    const { item } = await openMenu(page)
    const opened = waitForHoverWindow(context)
    await item.click()
    const hoverWindow = await opened

    const closed = hoverWindow.waitForEvent("close", { timeout: HIDE_TIMEOUT })
    await page.mouse.move(1, 1)
    await closed
  })

  /**
   * E2E-129-a: The hover window closes once the window of the page takes
   * the focus. On macOS, the page gets no event of the click that took it:
   * the hover state tells whether the menu stays.
   */
  const openAndFocusPage = async (
    context: BrowserContext,
    page: Page,
    moveAway: (menubar: Locator) => Promise<void>,
  ) => {
    const opened = await openMenu(page)
    const hoverWindowOpened = waitForHoverWindow(context)
    await opened.item.hover()
    const hoverWindow = await hoverWindowOpened
    await expect(hoverWindow.locator("main")).toBeVisible()

    const closed = hoverWindow.waitForEvent("close", { timeout: HIDE_TIMEOUT })
    const { windowId } = await getTabWindowInfo(context, page)
    // Where the click that takes the focus lands, within the hide delay.
    await moveAway(opened.menubar)
    await simulateWindowFocus(context, windowId)
    await closed
    return opened
  }

  test("E2E-129-a: the focus moving to the page with the pointer on it dismisses the menu", async ({
    context,
    page,
  }) => {
    const { menubar, testPage } = await openAndFocusPage(context, page, () =>
      page.mouse.move(1, 1),
    )
    await expect(menubar).toBeHidden()

    // Dismissal must not block the next selection.
    await testPage.selectText()
    await expect(menubar).toBeVisible()
  })

  test("E2E-129-b: the focus moving to the page with the pointer on the menu keeps the menu", async ({
    context,
    page,
  }) => {
    // Off the hover card item, which would show the window again.
    const { menubar } = await openAndFocusPage(context, page, (menubar) =>
      menubar.hover({ position: { x: 2, y: 2 } }),
    )
    // Past the menu's exit transition, had it been dismissed.
    await page.waitForTimeout(500)
    await expect(menubar).toBeVisible()
  })

  test("E2E-129-c: with keepMenuOpenOnFocusChange, the focus moving to the page keeps the menu", async ({
    context,
    page,
    getUserSettings,
    setUserSettings,
  }) => {
    const { startupMethod } = await getUserSettings()
    await setUserSettings({
      startupMethod: { ...startupMethod, keepMenuOpenOnFocusChange: true },
    })

    const { menubar, item } = await openAndFocusPage(context, page, () =>
      page.mouse.move(1, 1),
    )
    // Past the menu's exit transition, had it been dismissed.
    await page.waitForTimeout(500)
    await expect(menubar).toBeVisible()

    // Another command can be run on the same selection.
    const reopened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await reopened
    const closed = hoverWindow.waitForEvent("close", { timeout: HIDE_TIMEOUT })
    await page.mouse.move(1, 1)
    await closed

    // A click on the page still dismisses the menu.
    await page.mouse.click(1, 1)
    await expect(menubar).toBeHidden()
  })

  /**
   * E2E-130: Enter on the focused item opens the window, which stays while
   * the pointer does not move, and Esc on the page closes the window and
   * the menu.
   */
  test("E2E-130: Esc closes the hover window opened with Enter, and the menu", async ({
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

  /**
   * E2E-132: The hover window translates the text selected on the page into
   * the target language, and shows the translation.
   * The Translator API is a fake one (see installFakeTranslator): the test
   * checks the text and languages passed to the API, and that its result is
   * shown.
   */
  test("E2E-132: the hover window translates the selected text", async ({
    context,
    page,
  }) => {
    await installFakeTranslator(context)

    const { item } = await openMenu(page)
    const selectedText = await page.evaluate(() =>
      window.getSelection()!.toString().trim(),
    )
    expect(selectedText).not.toBe("")

    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened
    const main = hoverWindow.locator("main")

    // The selected text is translated from English into Japanese...
    await expect(main.getByText(/en\s*→\s*ja/)).toBeVisible({
      timeout: SHOW_TIMEOUT,
    })
    const calls = await hoverWindow.evaluate(
      () =>
        (globalThis as typeof globalThis & { __e2eTranslateCalls: unknown[] })
          .__e2eTranslateCalls,
    )
    expect(calls).toContainEqual({
      text: selectedText,
      source: "en",
      target: "ja",
    })
    // ...and the translation is shown.
    await expect(main.getByText(`[ja] ${selectedText}`)).toBeVisible()
  })

  /**
   * Opens the hover window of the translate command on the selected text,
   * and moves it to Picture-in-Picture with "Keep on top".
   */
  const openPictureInPicture = async (context: BrowserContext, page: Page) => {
    await installFakeTranslator(context)
    const { item } = await openMenu(page)
    const opened = waitForHoverWindow(context)
    await item.hover()
    const hoverWindow = await opened
    // The label follows the browser's language: Japanese locally, English
    // in CI.
    await hoverWindow
      .getByRole("button", { name: /^(最前面に表示|Keep on top)$/ })
      .click()
    await expect
      .poll(() =>
        hoverWindow.evaluate(
          () =>
            (
              globalThis as typeof globalThis & {
                documentPictureInPicture?: { window: Window | null }
              }
            ).documentPictureInPicture?.window != null,
        ),
      )
      .toBe(true)
    return hoverWindow
  }

  /**
   * Selects the first word of the element, and returns it. The pointer is
   * moved off the menu first, as the menu stops following the selection
   * while it is hovered.
   */
  const selectWord = async (page: Page, selector: string) => {
    await page.bringToFront()
    await page.mouse.move(1, 1)
    await new TestPage(page).selectText(selector)
    return await page.evaluate(() => window.getSelection()!.toString().trim())
  }

  /**
   * E2E-133: In the Picture-in-Picture window, the selected text is
   * translated, and so is another text selected later, at once.
   */
  test("E2E-133: the picture-in-picture window translates each selected text", async ({
    context,
    page,
  }) => {
    const hoverWindow = await openPictureInPicture(context, page)
    const first = await page.evaluate(() =>
      window.getSelection()!.toString().trim(),
    )
    await expect.poll(() => pipText(hoverWindow)).toContain(`[ja] ${first}`)

    const next = await selectWord(page, "h3")
    expect(next).not.toBe(first)
    await expect.poll(() => pipText(hoverWindow)).toContain(`[ja] ${next}`)
  })

  /**
   * E2E-134: The Picture-in-Picture window stays after the page moves to
   * another page, and translates the text selected there.
   */
  test("E2E-134: the picture-in-picture window translates the text selected after moving to another page", async ({
    context,
    page,
  }) => {
    const hoverWindow = await openPictureInPicture(context, page)

    await new TestPage(page).open(`${TEST_PAGE_URL}?k=another-page`)
    const text = await selectWord(page, "h3")
    await expect.poll(() => pipText(hoverWindow)).toContain(`[ja] ${text}`)
    expect(hoverWindow.isClosed()).toBe(false)
  })
})
