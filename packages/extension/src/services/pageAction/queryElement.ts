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
  for (const sel of splitSelectorList(selector)) {
    let el: HTMLElement | null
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

/**
 * Find every element matching the selector, in the same priority order as
 * queryElement(): comma-separated CSS selectors are tried in list order, and
 * the matches of each in document order. Used where the first match may not
 * be the right one, e.g. a selector list for a submit button that also
 * matches a hidden button (Claude's voice mode button).
 * An invalid CSS selector is treated as no match, as in queryElement().
 * @param selector - CSS selector (comma-separated fallbacks allowed) or XPath
 * @param selectorType - Type of selector
 * @returns HTMLElement[] - Matching elements, without duplicates
 */
export function queryElements(
  selector: string,
  selectorType: SelectorType,
): HTMLElement[] {
  if (selectorType === SelectorType.xpath) {
    const el = queryElement(selector, selectorType)
    return el ? [el] : []
  }
  const found: HTMLElement[] = []
  for (const sel of splitSelectorList(selector)) {
    let matches: HTMLElement[]
    try {
      matches = Array.from(document.querySelectorAll<HTMLElement>(sel))
    } catch {
      // Like queryElement(), an invalid selector can never match; skip it
      // and try the next one.
      warnInvalidSelectorOnce(sel)
      continue
    }
    for (const el of matches) {
      if (!found.includes(el)) found.push(el)
    }
  }
  return found
}

/**
 * Split a CSS selector list into its top-level selectors, trimmed, with
 * empty entries dropped. Unlike a plain split(","), commas inside
 * parentheses (`:is(a, b)`, `:has(a, b)`), attribute brackets, quoted
 * strings (`[data-x="a,b"]`) and backslash escapes (`#a\,b`) are kept,
 * so such selectors are not broken into invalid fragments.
 * Unbalanced brackets are not an error here: the fragment stays as it is,
 * and querySelector rejects it later (treated as no match).
 * @param selector - CSS selector list, e.g. "#a, button:is(.b, .c)"
 * @returns string[] - Top-level selectors in list order
 */
function splitSelectorList(selector: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quote: string | null = null
  let start = 0
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i]
    if (ch === "\\") {
      // Skip the escaped character, whatever it is.
      i++
      continue
    }
    if (quote) {
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === "(" || ch === "[") {
      depth++
    } else if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1)
    } else if (ch === "," && depth === 0) {
      parts.push(selector.slice(start, i))
      start = i + 1
    }
  }
  parts.push(selector.slice(start))
  return parts.map((s) => s.trim()).filter((s) => s.length > 0)
}

// queryElement is called from polling loops while waiting for elements, so
// warn only once per distinct invalid selector to avoid flooding the
// console. Without any log, a mistyped selector would fail silently and be
// indistinguishable from a genuinely missing element.
// The set lives as long as the content script and is never pruned: it only
// holds the invalid selectors of the commands actually run on the page, so
// it stays small in practice.
const warnedInvalidSelectors = new Set<string>()

function warnInvalidSelectorOnce(selector: string): void {
  if (warnedInvalidSelectors.has(selector)) return
  warnedInvalidSelectors.add(selector)
  console.warn(`Invalid CSS selector (treated as no match): ${selector}`)
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  splitSelectorList,
}
