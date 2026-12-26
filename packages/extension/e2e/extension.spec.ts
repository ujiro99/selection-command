import { test, expect } from "./fixtures"
import { TestPage } from "./pages/TestPage"
import { APP_ID } from "../src/const"
import { getServiceWorker } from "./utils/windows"
import { GA_COLLECT_URL } from "./utils/blockAnalytics"

/**
 * E2E-01: Verify that the extension content script is injected into the test page.
 * Checks that the root element with APP_ID exists in the DOM.
 */
test("E2E-01: extension is injected into the test page", async ({ page }) => {
  const testPage = new TestPage(page)
  await testPage.open()
  await expect(page.locator(`#${APP_ID}`)).toBeAttached()
})

/**
 * E2E-02: Verify that the browser of the tests can't reach GA4, so that no
 * test sends events to the production property (see blockAnalytics.ts).
 * The request is made from the extension's service worker, where the
 * extension sends its events. `no-cors` makes it succeed whenever the host
 * is reachable, so only the blocked host makes it fail. It carries no
 * measurement ID, so GA4 would not record it even if it got through.
 */
test("E2E-02: the test browser can't reach GA4", async ({ context }) => {
  const serviceWorker = await getServiceWorker(context)
  const result = await serviceWorker.evaluate(async (url) => {
    try {
      await fetch(url, { method: "POST", mode: "no-cors" })
      return "reached"
    } catch {
      return "blocked"
    }
  }, GA_COLLECT_URL)
  expect(result).toBe("blocked")
})
