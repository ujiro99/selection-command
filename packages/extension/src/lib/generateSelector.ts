// The package points bundlers to a source folder it does not ship, so import
// the built file directly.
import unique from "@cypress/unique-selector/lib/index.js"

/** Attributes that exist to find elements, in order of preference. */
const TEST_ID_ATTRIBUTES = [
  "data-testid",
  "data-test-id",
  "data-test",
  "data-cy",
  "data-qa",
]

/**
 * What to build selectors from, most stable first. `aria-label` and other
 * attributes that change with the language are left out, because recorded
 * commands are shared between users of different languages.
 */
const SELECTOR_TYPES = [
  ...TEST_ID_ATTRIBUTES,
  "id",
  "name",
  "attribute:for",
  "attribute:type",
  "attribute:role",
  "attribute:contenteditable",
  "class",
  "tag",
  "nth-child",
]

/** Names and values that are likely to differ on the next visit. */
const GENERATED_PATTERNS = [
  // Hashes and UUIDs
  /(?=[0-9a-f-]*\d)[0-9a-f]{6,}/i,
  // Counters and timestamps: "item-10423"
  /\d{3,}/,
  // Ids numbered by UI libraries: "radix-:r1:", "headlessui-menu-button-3"
  /^(radix|headlessui|react-aria|mui|downshift)\b.*\d|^ember\d+$/i,
  /:r[0-9a-z]*:|«.*»/i,
  // CSS-in-JS: "css-1x2y3z", "sc-bdVaJa"
  /^(css|sc|jss|emotion)-/i,
  // CSS Modules: "Button_root__a1B2c"
  /__(?=[\w-]*[A-Z0-9])[\w-]{5,8}$/,
]

/** Classes that come and go while the page is used. */
const STATE_CLASS =
  /^(is|has)-|(^|[-_])(active|focus|focused|hover|selected|checked|disabled|open|opened|closed|expanded|collapsed|visible|hidden|show|loading|loaded|blank|empty|current|pressed|dragging)$/i

/** Classes with a variant or an arbitrary value, as in Tailwind CSS. */
const UTILITY_CLASS = /[^\w-]/

const isGenerated = (value: string): boolean =>
  GENERATED_PATTERNS.some((pattern) => pattern.test(value))

const isStable = (type: string, key: string, value: string): boolean => {
  if (type === "class") {
    return (
      !STATE_CLASS.test(value) &&
      !UTILITY_CLASS.test(value) &&
      !isGenerated(value)
    )
  }
  if (type === "attribute") {
    return TEST_ID_ATTRIBUTES.includes(key) || !isGenerated(value)
  }
  return true
}

/**
 * Generate a CSS selector that points only to the element, and that keeps
 * working when another user opens the page in another language.
 * @param {Element} element The element to point to.
 * @returns {string | null} The selector, or null if the element cannot be
 *   found from its document (e.g. it was removed).
 */
export const generateSelector = (element: Element): string | null => {
  try {
    const selector = unique(element, {
      selectorTypes: SELECTOR_TYPES,
      filter: isStable,
    })
    if (!selector) return null
    const found = element.ownerDocument.querySelectorAll(selector)
    return found.length === 1 && found[0] === element ? selector : null
  } catch (e) {
    console.debug(e)
    return null
  }
}
