import { computedStyle } from "./computedStyle"

/*
 * The markers of list items, as the page shows them.
 */

const BULLET = "•"

/** Number of lists the item is in, 1 for a top-level one. */
export function listDepth(li: Element): number {
  let depth = 0
  for (let el = li.parentElement; el != null; el = el.parentElement) {
    if (el.tagName === "UL" || el.tagName === "OL") depth++
  }
  return Math.max(depth, 1)
}

const intAttribute = (el: Element, name: string): number =>
  Number.parseInt(el.getAttribute(name) ?? "", 10)

/** The number the list starts with; a reversed one ends with 1. */
function firstNumber(list: Element, step: number): number {
  const start = intAttribute(list, "start")
  if (!Number.isNaN(start)) return start
  if (step > 0) return 1
  return [...list.children].filter((el) => el.tagName === "LI").length
}

/** The number of the item in an ordered list, as the page counts it. */
function listNumber(li: Element, list: Element): number {
  const step = list.hasAttribute("reversed") ? -1 : 1
  let index = 0
  for (let el: Element | null = li; el; el = el.previousElementSibling) {
    if (el.tagName !== "LI") continue
    // The items after one with a value count on from it.
    const own = intAttribute(el, "value")
    if (!Number.isNaN(own)) return own + index * step
    index++
  }
  return firstNumber(list, step) + (index - 1) * step
}

const ROMAN: [number, string][] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
]

function toRoman(value: number): string {
  let rest = value
  return ROMAN.map(([n, letters]) => {
    const count = Math.floor(rest / n)
    rest %= n
    return letters.repeat(count)
  }).join("")
}

/** "a" to "z", then "aa", "ab", ... */
function toLetters(value: number): string {
  let text = ""
  for (let n = value; n > 0; n = Math.floor((n - 1) / 26)) {
    text = String.fromCharCode(97 + ((n - 1) % 26)) + text
  }
  return text
}

/** The number in the list style, in digits for the less common ones. */
function formatNumber(value: number, listStyleType: string): string {
  const [, letterCase, system] =
    /^(lower|upper)-(alpha|latin|roman)$/.exec(listStyleType) ?? []
  // The page shows digits too for the numbers these cannot write.
  if (system == null || value < 1 || (system === "roman" && value > 3999)) {
    return `${value}`
  }
  const text = system === "roman" ? toRoman(value) : toLetters(value)
  return letterCase === "upper" ? text.toUpperCase() : text
}

/**
 * The marker the page shows for the item, e.g. "•" or "3.", or undefined
 * when it shows none, e.g. in a menu made of a list.
 */
export function listMarker(li: Element): string | undefined {
  const { display, listStyleType = "" } = computedStyle(li) ?? {}
  if (listStyleType === "none") return undefined
  // Only the box of a list item has a marker, not e.g. a flex container.
  if (display && !display.includes("list-item")) return undefined
  const list = li.parentElement
  if (list?.tagName !== "OL") return BULLET
  return `${formatNumber(listNumber(li, list), listStyleType)}.`
}
