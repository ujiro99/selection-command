import { computedStyle, hasBox } from "./computedStyle"

/*
 * Which text of the page the user sees and selects.
 */

// Text that is not shown as text, the readings of ruby, which repeat the words
// they are on, and the fallback of embedded content, e.g. "Your browser does
// not support the video tag.", which checkVisibility takes as shown.
const SKIP_SELECTOR = [
  "script,style,noscript,template,textarea,select",
  "rt,rp",
  "video,audio,canvas,iframe,progress,meter",
].join(",")

/** Whether the text of the element is shown, as Selection.toString() does. */
function isVisible(el: Element): boolean {
  if (/^(hidden|collapse)$/.test(computedStyle(el)?.visibility ?? "")) {
    return false
  }
  // An element with "display: contents" has no box, but its
  // text is shown: the box its text is in tells.
  let box = el
  while (box.parentElement && computedStyle(box)?.display === "contents") {
    box = box.parentElement
  }
  return hasBox(box)
}

/**
 * Whether the element is only for screen readers: out of the flow, and
 * shrunk or clipped to nothing, e.g. the "[Highlight start]" that Google
 * puts around a highlight.
 */
function isScreenReaderOnly(el: Element): boolean {
  const style = computedStyle(el)
  if (style == null || !/^(absolute|fixed)$/.test(style.position)) return false
  const shrunk = [style.width, style.height].some((v) => parseFloat(v) <= 1)
  if (shrunk && /hidden|clip/.test(style.overflow)) return true
  // All the edges are the same, e.g. "rect(0px, 0px, 0px, 0px)".
  return /^rect\((\S+),? \1,? \1,? \1\)$/.test(style.clip)
}

/**
 * Creates a check of whether the user sees and selects the text directly in
 * an element. For one read of the page: it remembers the results.
 */
export function createVisibleTextCheck(): (parent: Element) => boolean {
  const cache = new Map<Element, boolean>()
  /** Whether the element, or one it is in, is only for screen readers. */
  const isHidden = (el: Element | null): boolean => {
    if (el == null) return false
    const cached = cache.get(el)
    if (cached != null) return cached
    const hidden = isScreenReaderOnly(el) || isHidden(el.parentElement)
    cache.set(el, hidden)
    return hidden
  }

  return (parent) =>
    parent.closest(SKIP_SELECTOR) == null &&
    isVisible(parent) &&
    // Text that cannot be selected is not in Selection.toString() either.
    computedStyle(parent)?.userSelect !== "none" &&
    !isHidden(parent)
}
