import { test, expect } from "./fixtures"
import { type BrowserContext, type Page, type Locator } from "@playwright/test"
import { TestPage } from "./pages/TestPage"
import { OptionsPage } from "./pages/OptionsPage"
import { TEST_IDS } from "@/testIds"
import { COMMAND_TYPE, SelectorType } from "@/const"
import { SESSION_STORAGE_KEY } from "@/services/storage/const"
import { attachConsole } from "./utils/logConsole"
import { getServiceWorker, getTabWindowInfo } from "./utils/windows"
import { readFileSync } from "node:fs"

const TEST_URL = "https://ujiro99.github.io/selection-command/en/test"

const testSettings = JSON.parse(
  readFileSync(new URL("./data/test-settings.json", import.meta.url), "utf-8"),
)

const SAKURA_CHECKER_ID = "b1856c00-d775-5fdc-89e9-94d1b6f786e5"

/**
 * Opens the options page, adds a new PageAction command with the given startUrl,
 * clicks the REC button, and waits for the recorder overlay to appear.
 * Returns the options page, the recorder page, and the complete button locator.
 */
async function openRecorder(
  context: BrowserContext,
  extensionId: string,
  startUrl: string = TEST_URL,
): Promise<{ optionsPage: Page; recorderPage: Page; completeButton: Locator }> {
  const optionsUrl = `chrome-extension://${extensionId}/src/options_page.html`
  const optionsPage = await context.newPage()
  await optionsPage.goto(optionsUrl)
  await optionsPage.waitForLoadState("domcontentloaded")

  await optionsPage
    .locator(`[data-testid="${TEST_IDS.addCommandButton}"]`)
    .click()

  const commandTypeButton = optionsPage.locator(
    `[data-testid="${TEST_IDS.commandType(COMMAND_TYPE.PAGE_ACTION)}"]`,
  )
  await commandTypeButton.waitFor({ state: "visible" })
  await commandTypeButton.click()

  const startUrlInput = optionsPage.locator(
    'input[name="pageActionOption.startUrl"]',
  )
  await startUrlInput.waitFor({ state: "visible" })
  await startUrlInput.fill(startUrl)

  const [recorderPage] = await Promise.all([
    context.waitForEvent("page", { timeout: 10_000 }),
    optionsPage.locator(`[data-testid="${TEST_IDS.recButton}"]`).click(),
  ])
  await recorderPage.waitForLoadState("domcontentloaded")

  const completeButton = recorderPage.locator(
    `[data-testid="${TEST_IDS.pageActionCompleteButton}"]`,
  )
  await completeButton.waitFor({ state: "visible", timeout: 10_000 })

  return { optionsPage, recorderPage, completeButton }
}

/**
 * Waits until the target element becomes visible on an Amazon page.
 * Amazon occasionally shows a "Continue shopping" bot-check interstitial
 * instead of the requested page. Clicking through it lands on the top page,
 * so navigate back to the originally requested URL afterwards.
 */
async function waitPastAmazonInterstitial(
  page: Page,
  target: Locator,
  timeout: number = 10_000,
  maxAttempts: number = 3,
): Promise<void> {
  const name = "Continue shopping"
  const continueButton = page
    .getByRole("button", { name })
    .or(page.getByRole("link", { name }))
    .first()
  for (let i = 0; i < maxAttempts; i++) {
    await target
      .or(continueButton)
      .first()
      .waitFor({ state: "visible", timeout })
    if (await target.first().isVisible()) return
    const requestedUrl = page.url()
    await continueButton.click()
    await page.waitForLoadState("domcontentloaded")
    await page.goto(requestedUrl, { waitUntil: "domcontentloaded" })
  }
  await target.waitFor({ state: "visible", timeout })
}

/**
 * Opens a product page of Amazon.com and runs the "Sakura Checker" command
 * on it. Returns the page the command opened, after it has shown the result
 * for the product, and the product page.
 */
async function runSakuraCheckerOnAmazon(
  context: BrowserContext,
  page: Page,
): Promise<{ sakuraPage: Page; productPage: Page }> {
  // Open Amazon.com
  await page.goto("https://www.amazon.com/")
  await page.waitForLoadState("domcontentloaded")

  // Search via the search box. The top page layout changes frequently
  // (e.g. seasonal sales), and opening the search URL directly is
  // rejected as bot traffic, so go through the search box instead.
  const searchBox = page.locator("#twotabsearchtextbox")
  await waitPastAmazonInterstitial(page, searchBox)
  await searchBox.fill("laptop")
  await searchBox.press("Enter")
  await page.waitForLoadState("domcontentloaded")

  // Click the first product link in the search results
  const productLink = page
    .locator("[data-component-type='s-search-result'] a[href*='/dp/']")
    .first()
  await productLink.waitFor({ state: "visible", timeout: 10_000 })
  await productLink.click()
  await page.waitForLoadState("domcontentloaded")

  const title = page.locator("#title")
  await waitPastAmazonInterstitial(page, title)

  // Get product id
  // Product ID is the segment after "/dp/" and before the next "/" -> B0DZZWMB2L
  // - Example: https://www.amazon.com/ASUS-ROG-Strix-Gaming-Laptop/dp/B0DZZWMB2L/
  const productId = page.url().split("/dp/")[1].split("/")[0]

  await page.waitForTimeout(200)
  await title.click({ clickCount: 3 })
  const menubar = page.locator(`[data-testid="${TEST_IDS.menuBar}"]`)
  await menubar.waitFor({ state: "visible" })
  await menubar.locator('[title="Action"]').hover()

  const [sakuraPage] = await Promise.all([
    context.waitForEvent("page", { timeout: 5000 }),
    page.locator("[role='menuitem'][aria-label='Sakura Checker']").click(),
  ])
  await sakuraPage.waitForLoadState("domcontentloaded")

  // Verify the target page shows the result for the product
  expect(sakuraPage.url()).toContain("sakura-checker.jp")
  await sakuraPage.waitForURL(`**${productId}**`, {
    timeout: 10_000,
    waitUntil: "domcontentloaded",
  })
  return { sakuraPage, productPage: page }
}

async function runActionCommand(
  context: BrowserContext,
  page: Page,
  commandTitle: string,
): Promise<Page> {
  const testPage = new TestPage(page)
  await testPage.open()
  await testPage.selectText("//h2[contains(text(), 'Browser')]")

  const menubar = await testPage.getMenuBar()
  await menubar.locator('[title="Action"]').hover()

  const [actionPage] = await Promise.all([
    context.waitForEvent("page", { timeout: 5000 }),
    page.locator(`[role='menuitem'][aria-label='${commandTitle}']`).click(),
  ])
  await actionPage.waitForLoadState("domcontentloaded")

  return actionPage
}

/** Returns the params of the steps recorded so far, of the given types only. */
async function getRecordedParams(
  context: BrowserContext,
  types: string[],
): Promise<Record<string, unknown>[]> {
  const worker = await getServiceWorker(context)
  const params = await worker.evaluate(async (key) => {
    const data = (await chrome.storage.session.get(key))[key] as {
      steps: { param: Record<string, unknown> }[]
    }
    return data.steps.map((step) => step.param)
  }, SESSION_STORAGE_KEY.PA_RECORDING)
  return params.filter((param) => types.includes(param.type as string))
}

test.describe("PageAction Commands", () => {
  test.beforeEach(async ({ context, extensionId, getCommands }) => {
    const optionsPage = new OptionsPage(context, extensionId, getCommands)
    await optionsPage.importSettings()
    await optionsPage.close()
  })

  /**
   * E2E-40: Verify that clicking an element during PageAction recording
   * creates a click step in the step list, and completing the recording
   * saves the steps back to the command editor.
   */
  test("E2E-40: PageAction recording captures click actions", async ({
    context,
    extensionId,
  }) => {
    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )

    // Click on a heading element to record a click step
    await recorderPage.locator("h2").first().click()

    // Verify the click step appears in the Controller's step list
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("click")}"]`,
      ),
    ).toBeVisible({ timeout: 5_000 })

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-41: Verify that pressing the Enter key during PageAction recording
   * creates a keyboard step in the step list.
   */
  test("E2E-41: PageAction recording captures Enter key", async ({
    context,
    extensionId,
    page,
  }) => {
    attachConsole(page)

    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )

    // Click a WYSIWYG editor's contentEditable element to focus it (records a click step), then press Enter
    const editor = recorderPage.locator("[contenteditable='true']").first()
    await editor.click()
    await recorderPage.keyboard.press("Enter")

    // Verify the keyboard step appears in the Controller's step list
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("keyboard")}"]`,
      ),
    ).toBeVisible({ timeout: 5_000 })

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-39: Verify that pressing Ctrl+K on the page (outside of an input)
   * during PageAction recording creates a keyboard step with the modifier.
   */
  test("E2E-39: PageAction recording captures Ctrl+K", async ({
    context,
    extensionId,
    page,
  }) => {
    attachConsole(page)

    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )

    // Click a heading, which is not an input, so that Ctrl+K is recorded
    // (keys in inputs are recorded as text input instead).
    await recorderPage.locator("h2").first().click()
    await recorderPage.keyboard.press("Control+k")

    // The keyboard step appears in the Controller's step list.
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("keyboard")}"]`,
      ),
    ).toBeVisible({ timeout: 5_000 })

    // The recorded step has the key and the modifier, labeled "Ctrl+k".
    expect(await getRecordedParams(context, ["keyboard"])).toEqual([
      expect.objectContaining({ key: "k", ctrlKey: true, label: "Ctrl+k" }),
    ])

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-42: Verify that typing text into an input element during PageAction
   * recording creates an input step in the step list.
   */
  test("E2E-42: PageAction recording captures text input on input elements", async ({
    context,
    extensionId,
  }) => {
    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )

    // Click a text input (records a click step), then type text (records an input step)
    const textInput = recorderPage.locator('input[type="text"]').first()
    await textInput.click()
    await textInput.pressSequentially("hello")

    // Verify the input step appears in the Controller's step list
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("input")}"]`,
      ),
    ).toBeVisible({ timeout: 5_000 })

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-43: Verify that typing text into a contentEditable element during
   * PageAction recording creates an input step in the step list.
   */
  test("E2E-43: PageAction recording captures text input on contentEditable", async ({
    context,
    extensionId,
  }) => {
    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )

    // Wait for the WYSIWYG editor's contentEditable element to be rendered
    const editor = recorderPage.locator("[contenteditable='true']").first()
    await editor.waitFor({ state: "visible", timeout: 10_000 })

    // Click the editor, then type text. The click lands on a paragraph
    // inside the editor, but is recorded on the editor itself.
    await editor.click()
    await editor.pressSequentially("hello")

    // Verify the input step appears in the Controller's step list
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("input")}"]`,
      ),
    ).toBeVisible({ timeout: 5_000 })

    // The click is combined into the input step, whose selector points only
    // to the editor itself, not to a paragraph that the editor rebuilds
    const params = await getRecordedParams(context, ["click", "input"])
    expect(params).toEqual([expect.objectContaining({ type: "input" })])
    const { selector, selectorType } = params[0]
    expect(selectorType).toBe(SelectorType.css)
    const matches = recorderPage.locator(`css=${selector}`)
    await expect(matches).toHaveCount(1)
    expect(
      await matches.evaluate(
        (el) =>
          (el as HTMLElement).isContentEditable &&
          !el.parentElement?.isContentEditable,
      ),
    ).toBe(true)

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-152: Verify that continuing the recording of a command saved with an
   * XPath replaces it with a CSS selector, and does not enter the text twice.
   */
  test("E2E-152: PageAction recording continues an input step saved with an XPath", async ({
    context,
    extensionId,
  }) => {
    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )
    const textInput = recorderPage.locator('input[type="text"]').first()
    await textInput.waitFor({ state: "visible" })

    // Load the steps as the editor does for a saved command
    const worker = await getServiceWorker(context)
    await worker.evaluate(async (key) => {
      const data = (await chrome.storage.session.get(key))[key] as object
      const base = { delayMs: 0, skipRenderWait: false }
      const steps = [
        { ...base, id: "s", param: { type: "start", label: "Start" } },
        {
          ...base,
          id: "i",
          param: {
            type: "input",
            label: "Text",
            value: "hello",
            selector: "(//input[@type='text'])[1]",
            selectorType: "xpath",
          },
        },
        { ...base, id: "e", param: { type: "end", label: "End" } },
      ]
      await chrome.storage.session.set({ [key]: { ...data, steps } })
    }, SESSION_STORAGE_KEY.PA_RECORDING)
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("input")}"]`,
      ),
    ).toBeVisible()

    const previewButton = recorderPage.locator("button:has(svg.lucide-play)")
    await previewButton.click()
    await expect(textInput).toHaveValue("hello")

    // The recording resumes when the preview ends
    await expect(
      recorderPage.locator("button:has(svg.lucide-disc-3)"),
    ).toBeVisible({ timeout: 10_000 })
    await textInput.click()
    await textInput.press("End")
    await textInput.pressSequentially(" world")

    await expect
      .poll(() => getRecordedParams(context, ["click", "input"]))
      .toEqual([
        expect.objectContaining({
          type: "input",
          value: "hello world",
          selectorType: SelectorType.css,
        }),
      ])

    // The text is entered once on replay
    await textInput.evaluate((el: HTMLInputElement) => (el.value = ""))
    await previewButton.click()
    await expect(textInput).toHaveValue("hello world")

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-44: Verify that scrolling the page during PageAction recording
   * creates a scroll step in the step list.
   * The scroll listener ignores events when scrollX < 10 && scrollY < 10.
   */
  test("E2E-44: PageAction recording captures scroll actions", async ({
    context,
    extensionId,
  }) => {
    const { optionsPage, recorderPage, completeButton } = await openRecorder(
      context,
      extensionId,
    )

    // Scroll the page so that scrollY >= 10 to trigger the scroll step recording
    await recorderPage.evaluate(() => window.scrollBy(0, 300))

    // Verify the scroll step appears in the Controller's step list
    await expect(
      recorderPage.locator(
        `[data-testid="${TEST_IDS.pageActionStep("scroll")}"]`,
      ),
    ).toBeVisible({ timeout: 5_000 })

    await completeButton.click()
    await optionsPage.close()
  })

  /**
   * E2E-45: Verify that a PageAction command executes and opens the target page in a new tab.
   */
  test("E2E-45: PageAction command opens target page in a new tab", async ({
    context,
    page,
  }) => {
    const testPage = new TestPage(page)
    await testPage.open()
    await testPage.selectText("//h2[contains(text(), 'Browser')]")
    const menubar = await testPage.getMenuBar()

    // Open the Action folder (icon-only button; find by title attribute)
    await menubar.locator('[title="Action"]').hover()

    const [newPage] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      page
        .locator("[role='menuitem'][aria-label='Character Counter (Tab)']")
        .click(),
    ])
    await newPage.waitForLoadState("domcontentloaded")

    expect(newPage.url()).toContain("web-toolbox.dev/tools/character-counter")
    await newPage.waitForFunction(
      () => {
        const textarea = document.querySelector("textarea")
        return textarea ? textarea.value === "Browser" : false
      },
      null,
      { timeout: 10_000 },
    )
    const value = await newPage.locator("textarea").inputValue()
    expect(value).toBe("Browser")

    // The target page is an active tab of the source window.
    const source = await getTabWindowInfo(context, page)
    const target = await getTabWindowInfo(context, newPage)
    expect(target.windowType).toBe("normal")
    expect(target.windowId).toBe(source.windowId)
    expect(target.active).toBe(true)
  })

  /**
   * E2E-46: Verify that a PageAction command opens the target page as a background tab.
   * The original test page URL should remain unchanged after the command executes.
   */
  test(
    "E2E-46: PageAction command opens target page as background tab",
    { tag: "@external" },
    async ({ context, page }) => {
      test.skip(
        !!process.env.CI,
        "Do not run tests for external services in CI.",
      )
      // Amazon and Sakura Checker are slow to respond at times.
      test.setTimeout(60_000)

      const { sakuraPage, productPage } = await runSakuraCheckerOnAmazon(
        context,
        page,
      )

      // The result is in an inactive tab of the source window, and the
      // product page stays the active tab.
      const source = await getTabWindowInfo(context, productPage)
      const target = await getTabWindowInfo(context, sakuraPage)
      expect(target.windowType).toBe("normal")
      expect(target.windowId).toBe(source.windowId)
      expect(target.active).toBe(false)
      expect(source.active).toBe(true)
    },
  )

  /**
   * E2E-47: Verify that built-in variables referenced by a user variable are
   * expanded when the PageAction input step executes.
   */
  test("E2E-47: PageAction expands built-in variables in a user variable", async ({
    context,
    page,
  }) => {
    const actionPage = await runActionCommand(
      context,
      page,
      "User Variable with Built-ins",
    )

    await expect(
      actionPage.locator('input[placeholder="text input"]'),
    ).toHaveValue(`Selected: Browser / Source: ${TEST_URL}`, {
      timeout: 10_000,
    })
  })

  /**
   * E2E-48: Verify that a user variable can reference user variables defined
   * before it and that the fully expanded value reaches the input step.
   */
  test("E2E-48: PageAction expands preceding user variables", async ({
    context,
    page,
  }) => {
    const actionPage = await runActionCommand(
      context,
      page,
      "Nested User Variables",
    )

    await expect(
      actionPage.locator('input[placeholder="text input"]'),
    ).toHaveValue("Explain Topic: Browser", { timeout: 10_000 })
  })

  /**
   * E2E-49: Verify that the Sakura Checker command, played in the foreground,
   * checks the URL of the current page in an active tab.
   */
  test(
    "E2E-49: PageAction command checks the current page with Sakura Checker in a new tab",
    { tag: "@external" },
    async ({ context, extensionId, getCommands, page }) => {
      test.skip(
        !!process.env.CI,
        "Do not run tests for external services in CI.",
      )
      // Amazon and Sakura Checker are slow to respond at times.
      test.setTimeout(60_000)

      // Play the Sakura Checker command in an active tab instead of a
      // background tab.
      const optionsPage = new OptionsPage(context, extensionId, getCommands)
      await optionsPage.importSettings({
        ...testSettings,
        commands: testSettings.commands.map(
          (c: { id: string; pageActionOption?: object }) =>
            c.id === SAKURA_CHECKER_ID
              ? {
                  ...c,
                  pageActionOption: { ...c.pageActionOption, openMode: "tab" },
                }
              : c,
        ),
      })
      await optionsPage.close()

      const { sakuraPage, productPage } = await runSakuraCheckerOnAmazon(
        context,
        page,
      )

      const source = await getTabWindowInfo(context, productPage)
      const target = await getTabWindowInfo(context, sakuraPage)
      expect(target.windowType).toBe("normal")
      expect(target.windowId).toBe(source.windowId)
      expect(target.active).toBe(true)
    },
  )
})
