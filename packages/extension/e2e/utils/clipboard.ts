import type { BrowserContext, Page } from "@playwright/test"

type ExecutionContext = {
  id: number
  origin: string
  auxData?: { type?: string }
}

/**
 * Makes navigator.clipboard.readText() fail in the extension's content
 * script of the page, as it does when the page does not have the focus
 * ("Document is not focused"), e.g. when a side panel has taken it.
 * Headless Chrome never moves the focus away from the page, so the failure is
 * reproduced in the content script's isolated world through the Chrome
 * DevTools Protocol. The page's own world is not changed.
 */
export const failClipboardReadInContentScript = async (
  context: BrowserContext,
  page: Page,
): Promise<void> => {
  const cdp = await context.newCDPSession(page)
  const contexts: ExecutionContext[] = []
  cdp.on("Runtime.executionContextCreated", (event) => {
    contexts.push((event as { context: ExecutionContext }).context)
  })
  // Enabling reports the existing execution contexts.
  await cdp.send("Runtime.enable")
  const isolated = contexts.filter(
    (c) =>
      c.auxData?.type === "isolated" &&
      c.origin.startsWith("chrome-extension://"),
  )
  if (isolated.length === 0) {
    throw new Error("the content script's isolated world is not found")
  }
  await Promise.all(
    isolated.map(({ id }) =>
      cdp.send("Runtime.evaluate", {
        contextId: id,
        expression: `Object.defineProperty(navigator.clipboard, "readText", {
          configurable: true,
          value: () =>
            Promise.reject(
              new DOMException("Document is not focused.", "NotAllowedError"),
            ),
        })`,
      }),
    ),
  )
  await cdp.send("Runtime.disable")
  await cdp.detach()
}

/**
 * Brings the page to the front, clears its selection, and writes the text to
 * the clipboard: a shortcut then runs with the clipboard text, when it is
 * set to use the clipboard without a selection.
 */
export const writeClipboardWithoutSelection = async (
  context: BrowserContext,
  page: Page,
  text: string,
): Promise<void> => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.bringToFront()
  await page.evaluate(async (text) => {
    window.getSelection()!.removeAllRanges()
    await navigator.clipboard.writeText(text)
  }, text)
}
