import { expect } from "@playwright/test"
import type { BrowserContext, CDPSession, Page } from "@playwright/test"
import { getServiceWorker, getTabWindowInfo } from "./windows"

type TargetInfo = {
  targetId: string
  type: string
  url: string
  attached: boolean
}

/**
 * A page shown in the side panel. Playwright does not expose side panels as
 * pages, so it is reached through the Chrome DevTools Protocol.
 */
export type SidePanelTarget = {
  url: string
  /** Evaluates the expression in the side panel and returns its value. */
  evaluate: <T>(expression: string) => Promise<T>
  /**
   * Detaches the CDP session used to reach the side panel. It is detached
   * anyway when the page closes; call this when looking for the side panel
   * again in the same test.
   */
  dispose: () => Promise<void>
}

/** Returns the side panel options set for the tab of the given page. */
export const getSidePanelOptions = async (
  context: BrowserContext,
  page: Page,
): Promise<chrome.sidePanel.PanelOptions> => {
  const { tabId } = await getTabWindowInfo(context, page)
  const sw = await getServiceWorker(context)
  return await sw.evaluate(
    (tabId) => chrome.sidePanel.getOptions({ tabId }),
    tabId,
  )
}

/**
 * Waits for a page whose URL matches the pattern to be shown outside of
 * the tabs and windows Playwright knows of, i.e. in the side panel.
 * The CDP session used to reach the side panel is detached when the page
 * closes, or at once when the side panel is not found.
 */
export const waitForSidePanel = async (
  context: BrowserContext,
  page: Page,
  urlPattern: RegExp,
  timeout = 10_000,
): Promise<SidePanelTarget> => {
  const cdp = await context.newCDPSession(page)
  const detach = () => cdp.detach().catch(() => {})
  try {
    const deadline = Date.now() + timeout
    for (;;) {
      const { targetInfos } = (await cdp.send("Target.getTargets")) as {
        targetInfos: TargetInfo[]
      }
      const knownUrls = new Set(context.pages().map((p) => p.url()))
      const target = targetInfos.find(
        (t) =>
          t.type === "page" && urlPattern.test(t.url) && !knownUrls.has(t.url),
      )
      if (target) {
        const evaluate = await attach(cdp, target)
        // The session stays for evaluate() until the page closes.
        page.once("close", detach)
        return { url: target.url, evaluate, dispose: detach }
      }
      if (Date.now() > deadline) {
        throw new Error(`side panel not found: ${urlPattern}`)
      }
      await page.waitForTimeout(200)
    }
  } catch (e) {
    await detach()
    throw e
  }
}

/**
 * Attaches to the target without a flat session, which Playwright's
 * CDPSession cannot address, and relays Runtime.evaluate to it.
 */
const attach = async (
  cdp: CDPSession,
  target: TargetInfo,
): Promise<SidePanelTarget["evaluate"]> => {
  const { sessionId } = (await cdp.send("Target.attachToTarget", {
    targetId: target.targetId,
    flatten: false,
  })) as { sessionId: string }

  let nextId = 1
  const evaluate = <T>(expression: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = nextId++
      const onMessage = (event: { sessionId?: string; message: string }) => {
        if (event.sessionId !== sessionId) return
        const message = JSON.parse(event.message)
        if (message.id !== id) return
        cdp.off("Target.receivedMessageFromTarget", onMessage)
        if (message.error) reject(new Error(message.error.message))
        else if (message.result.exceptionDetails) {
          reject(new Error(message.result.exceptionDetails.text))
        } else resolve(message.result.result.value as T)
      }
      cdp.on("Target.receivedMessageFromTarget", onMessage)
      cdp
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({
            id,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true, awaitPromise: true },
          }),
        })
        .catch((e) => {
          cdp.off("Target.receivedMessageFromTarget", onMessage)
          reject(e)
        })
    })

  return evaluate
}

/**
 * Waits until the side panel shows all the texts. The side panel may be
 * navigating meanwhile, e.g. while an AI service loads, which fails an
 * evaluation: that counts as not shown yet.
 */
export const expectSidePanelText = async (
  sidePanel: SidePanelTarget,
  texts: string[],
  timeout = 15_000,
): Promise<void> => {
  const shows = () =>
    sidePanel
      .evaluate<boolean>(
        `(() => {
          const text = document.body?.innerText ?? ""
          return ${JSON.stringify(texts)}.every((t) => text.includes(t))
        })()`,
      )
      .catch(() => false)
  await expect.poll(shows, { timeout }).toBe(true)
}
