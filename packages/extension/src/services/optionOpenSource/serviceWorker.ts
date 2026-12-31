import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { openOptionPage } from "@/services/chrome"
import { OPTION_PAGE_PATH, SCREEN } from "@/const"
import {
  clearOptionOpenSource,
  recordOptionOpenSource,
  type OptionOpenSource,
} from "./index"

/**
 * openOptionPage() that also records how the page was opened. When a loaded
 * options page is only brought to the front, the page does not load again,
 * so option_screen_opened is sent from here with `tab_reused`.
 *
 * The page is opened without waiting for the record to be written: writing
 * the session storage is far quicker than loading the page, and callers
 * expect the tab to be opened right away.
 */
export async function openOptionPageFrom(
  source: OptionOpenSource,
  path: string = OPTION_PAGE_PATH,
  excludeTabId?: number,
): ReturnType<typeof openOptionPage> {
  const recorded = recordOptionOpenSource(source)
  const result = await openOptionPage(path, excludeTabId)
  if (result.reused) {
    await recorded
    await clearOptionOpenSource()
    void sendEvent(
      ANALYTICS_EVENTS.OPTION_SCREEN_OPENED,
      { open_source: source, tab_reused: "true" },
      SCREEN.SERVICE_WORKER,
    )
  }
  return result
}
