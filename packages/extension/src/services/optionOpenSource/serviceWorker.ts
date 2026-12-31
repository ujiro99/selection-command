import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { openOptionPage } from "@/services/chrome"
import { OPTION_PAGE_PATH, SCREEN } from "@/const"
import {
  clearOptionOpenSource,
  recordOptionOpenSource,
  type OptionOpenSource,
} from "./index"

/**
 * openOptionPage() that also records how the page was opened. When an
 * options page tab that has finished loading is only brought to the front,
 * the page does not load again, so option_screen_opened is sent from here
 * with `tab_reused`. A tab still loading reads the source itself.
 *
 * The page is opened without waiting for the record to be written: writing
 * the session storage is far quicker than loading the page, and callers
 * expect the tab to be opened right away.
 */
export function openOptionPageFrom(
  source: OptionOpenSource,
  path: string = OPTION_PAGE_PATH,
): ReturnType<typeof openOptionPage> {
  const recorded = recordOptionOpenSource(source)
  // Promise.resolve keeps a value that is not a promise from throwing here.
  return Promise.resolve(openOptionPage(path)).then(async (result) => {
    // A navigation (path with parameters) loads the page, which reads the
    // source itself.
    const reusedLoadedTab =
      result != null &&
      !result.created &&
      path === OPTION_PAGE_PATH &&
      result.tab?.status === "complete" &&
      !result.tab?.pendingUrl
    if (reusedLoadedTab) {
      await recorded
      await clearOptionOpenSource()
      sendEvent(
        ANALYTICS_EVENTS.OPTION_SCREEN_OPENED,
        { open_source: source, tab_reused: "true" },
        SCREEN.SERVICE_WORKER,
      )
    }
    return result
  })
}
