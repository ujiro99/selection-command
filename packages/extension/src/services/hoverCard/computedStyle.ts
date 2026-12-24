/** The style the page shows the element in; undefined outside a window. */
export const computedStyle = (el: Element): CSSStyleDeclaration | undefined =>
  el.ownerDocument.defaultView?.getComputedStyle(el)

/**
 * Whether the element has a box, i.e. is laid out: not one in "display: none"
 * nor one with "display: contents".
 */
export function hasBox(el: Element): boolean {
  // checkVisibility is not in every environment, e.g. jsdom.
  return el.checkVisibility?.() ?? true
}
