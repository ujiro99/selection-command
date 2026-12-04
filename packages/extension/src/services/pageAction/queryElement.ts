import { getElementByXPath, isValidXPath } from "@/services/dom"
import { SelectorType } from "@/const"

/**
 * Find an element by selector type, shared by the foreground and background
 * tab dispatchers. Throws for an invalid XPath so callers fail fast instead
 * of polling until timeout. An invalid CSS selector, on the other hand, is
 * treated as no match: it can never match an element, and aborting the
 * whole action with a SyntaxError helps no one.
 * @param selector - CSS selector (comma-separated fallbacks allowed) or XPath
 * @param selectorType - Type of selector
 * @returns HTMLElement | null - Found element (null if no match)
 */
export function queryElement(
  selector: string,
  selectorType: SelectorType,
): HTMLElement | null {
  if (selectorType === SelectorType.xpath) {
    if (!isValidXPath(selector)) throw new Error(`Invalid XPath: ${selector}`)
    return getElementByXPath(selector)
  }
  const selectors = selector.split(",").map((s) => s.trim())
  for (const sel of selectors) {
    let el: HTMLElement | null = null
    try {
      el = document.querySelector<HTMLElement>(sel)
    } catch {
      // An invalid selector can never match; skip it and try the next one.
      warnInvalidSelectorOnce(sel)
      continue
    }
    if (el) return el
  }
  return null
}

// queryElement is called from polling loops while waiting for elements, so
// warn only once per distinct invalid selector to avoid flooding the
// console. Without any log, a mistyped selector would fail silently and be
// indistinguishable from a genuinely missing element.
const warnedInvalidSelectors = new Set<string>()

function warnInvalidSelectorOnce(selector: string): void {
  if (warnedInvalidSelectors.has(selector)) return
  warnedInvalidSelectors.add(selector)
  console.warn(`Invalid CSS selector (treated as no match): ${selector}`)
}
