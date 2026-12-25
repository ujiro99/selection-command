import type { BrowserContext, Page } from "@playwright/test"

const HOVER_WINDOW_URL = "hover_card_window.html"

// The menu item's show delay (400ms), with room for the window to open.
const SHOW_TIMEOUT = 5_000

/** Waits for the hover card window to open. Call it before hovering. */
export const waitForHoverWindow = (context: BrowserContext): Promise<Page> =>
  context.waitForEvent("page", {
    predicate: (p) => p.url().includes(HOVER_WINDOW_URL),
    timeout: SHOW_TIMEOUT,
  })

/** Text shown in the Picture-in-Picture window of the hover window. */
export const pipText = (hoverWindow: Page) =>
  hoverWindow
    .evaluate(
      () =>
        (
          globalThis as typeof globalThis & {
            documentPictureInPicture?: { window: Window | null }
          }
        ).documentPictureInPicture?.window?.document.body.innerText ?? "",
    )
    // The window may be closing or navigating: not shown yet.
    .catch(() => "")
