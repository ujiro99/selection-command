// The package points bundlers to a source folder it does not ship, so import
// the built file directly. MIT licensed, see public/third-party.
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
  /^(radix|headlessui|react-aria|react-select|rc_select|mui|mat|cdk|downshift|ui-id|el-id|gwt-uid|tippy)(?![a-z]).*\d|^ember\d+$/i,
  /:r[0-9a-z]*:|«.*»|_r_[0-9a-z]+_/i,
  // Random strings: "field-k3j9xq2m8"
  /(?=[0-9a-z]{8})[0-9a-z]*\d[a-z]{1,2}\d/i,
  // CSS-in-JS: "css-1x2y3z", "sc-bdVaJa", "svelte-1x2y3z"
  /^(css|sc|jss|emotion|svelte)-/i,
  // Classes numbered by JSS: "jss42", "makeStyles-root-12"
  /^jss\d+$|^makeStyles-.*\d$/,
  // CSS Modules: "Button_root__a1B2c"
  /__(?=[\w-]*[A-Z0-9])[\w-]{5,8}$/,
  // CSS Modules named by Vite: "_button_1a2bc_12"
  /^_[\w-]+_[0-9a-z]{5,}_\d+$/i,
]

/** Classes that come and go while the page is used. */
const STATE_CLASS =
  /^(is|has)-|(^|[-_])(active|focus|focused|focus-?visible|hover|selected|checked|disabled|open|opened|closed|expanded|collapsed|visible|hidden|show|loading|loaded|blank|empty|current|pressed|dragging|touched|untouched|pristine|dirty|valid|invalid|pending|submitted)$/i

/** State classes in camel case: "isActive", but not "island" */
const CAMEL_STATE_CLASS = /^(is|has)[A-Z]/

/** Classes with a variant or an arbitrary value, as in Tailwind CSS. */
const UTILITY_CLASS = /[^\w-]/

/**
 * How many classes of an element to use at most. The library tries every
 * combination of up to three, which freezes the page with dozens of classes.
 */
const MAX_CLASSES = 10

const isGenerated = (value: string): boolean =>
  GENERATED_PATTERNS.some((pattern) => pattern.test(value))

const isStable = (type: string, key: string, value: string): boolean => {
  if (type === "class") {
    return (
      !STATE_CLASS.test(value) &&
      !CAMEL_STATE_CLASS.test(value) &&
      !UTILITY_CLASS.test(value) &&
      !isGenerated(value)
    )
  }
  if (type === "attribute") {
    // Replaying splits selectors at commas (see queryElement)
    if (value.includes(",")) return false
    return TEST_ID_ATTRIBUTES.includes(key) || !isGenerated(value)
  }
  return true
}

const createFilter = (): typeof isStable => {
  let classCount = 0
  return (type, key, value) => {
    // The library reads the tag of each element after its classes
    if (type === "tag") classCount = 0
    if (!isStable(type, key, value)) return false
    return type !== "class" || ++classCount <= MAX_CLASSES
  }
}

/**
 * A part of a selector that names no id, attribute or class. The parts the
 * library makes are a tag, an id, classes, an attribute or `:nth-child(n)`,
 * so `#`, `.` and `[` appear only in an id, a class or an attribute.
 */
const UNANCHORED_PART = /^[^#.[]*$/

/**
 * How many elements above a selector of tags and positions to look through
 * for one with an id, an attribute or a class. The longer the selector, the
 * more changes of the page break it.
 */
const MAX_ANCHOR_DISTANCE = 5

type LibrarySelector = {
  selector: string
  /** The outermost element the selector names. */
  top: Element
  /** How many elements the selector names. */
  length: number
  /** Whether the selector starts with an id, an attribute or a class. */
  anchored: boolean
}

/**
 * Generate a selector with the library, which walks up from the element only
 * until the selector points to one element on the page.
 */
const generateLibrarySelector = (element: Element): LibrarySelector | null => {
  // Filled with the part of each element the library walks through
  const parts = new Map<Element, string>()
  const selector = unique(element, {
    selectorTypes: SELECTOR_TYPES,
    filter: createFilter(),
    selectorCache: parts,
  })
  if (selector == null) return null
  let top = element
  while (top.parentElement && parts.has(top.parentElement)) {
    top = top.parentElement
  }
  const topPart = parts.get(top)
  return {
    selector,
    top,
    length: parts.size,
    // Without the parts, as if a later version of the library stopped
    // filling them, the selector is kept as is
    anchored: topPart == null || !UNANCHORED_PART.test(topPart),
  }
}

const pointsOnlyTo = (selector: string, element: Element): boolean => {
  try {
    const found = element.ownerDocument.querySelectorAll(selector)
    return found.length === 1 && found[0] === element
  } catch {
    return false
  }
}

/**
 * Start a selector from the nearest ancestor with an id, an attribute or a
 * class. A selector that starts with a tag or a position, such as
 * `div > :nth-child(2)`, also points to elements elsewhere on a page that
 * has more of them, as when it is loading or shows more content.
 * The children of the body are not counted by position: scripts and
 * extensions add elements there, which changes the positions on each visit.
 * @param {LibrarySelector} from The selector to start from an ancestor.
 * @param {number} distance How many elements above it to look through.
 * @returns {string | null} The selector, or null if no such ancestor is
 *   close enough.
 */
const anchorToAncestor = (
  { selector, top }: LibrarySelector,
  distance: number,
): string | null => {
  const body = top.ownerDocument.body
  const parent = top.parentElement
  if (!parent || parent === body || !body.contains(parent)) return null
  const above = generateLibrarySelector(parent)
  if (above == null || above.length > distance) return null
  const anchor = above.anchored
    ? above.selector
    : anchorToAncestor(above, distance - above.length)
  return anchor && `${anchor} > ${selector}`
}

/**
 * Generate a CSS selector that points only to the element, and that keeps
 * working when another user opens the page in another language.
 * @param {Element} element The element to point to.
 * @returns {string} The selector, or an empty string if the element cannot be
 *   found from its document (e.g. it was removed, or is in a shadow tree),
 *   or is outside the body.
 */
export const generateSelector = (element: Element): string => {
  // Outside the body is the root element, which gets the clicks on the
  // scrollbar and the blank area of the page. In a shadow tree, the library
  // checks the uniqueness only within the tree.
  if (!element.ownerDocument?.body?.contains(element)) return ""
  try {
    const result = generateLibrarySelector(element)
    if (result == null) return ""
    if (result.anchored) return result.selector
    const anchored = anchorToAncestor(result, MAX_ANCHOR_DISTANCE)
    // An ancestor only narrows the selector down, but make sure of it
    return anchored && pointsOnlyTo(anchored, element)
      ? anchored
      : result.selector
  } catch (e) {
    console.debug(e)
    return ""
  }
}
