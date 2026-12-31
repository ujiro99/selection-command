import { openOptionPage } from "@/services/chrome"
import { OPTION_PAGE_PATH } from "@/const"
import {
  clearOptionOpenSource,
  recordOptionOpenSource,
  type OptionOpenSource,
} from "./index"

/**
 * openOptionPage() that also records how the page was opened. The page reads
 * the record as it loads, or, when it is already open and only brought to
 * the front, as the record changes.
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
  try {
    return await openOptionPage(path, excludeTabId)
  } catch (e) {
    // Not left for the next page that opens.
    await recorded
    await clearOptionOpenSource()
    throw e
  }
}
