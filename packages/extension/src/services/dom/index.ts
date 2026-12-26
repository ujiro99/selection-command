import type { Point } from "@/types"

import { isEmpty, unique } from "@/lib/utils"
import {
  extractUrlsFromText,
  findUrlsInText,
  toLinkUrl,
} from "@/lib/urlExtractor"
import {
  APP_ID,
  PAGE_HTML_MAX_CHARS,
  POPUP_DISABLED_ATTR,
  PAGE_ACTION_RENDER_WAIT_MAX,
} from "@/const"

export function linksInSelection(): string[] {
  const selection = document.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return []
  }
  const range = selection.getRangeAt(0)
  if (!range) {
    return []
  }
  const link = linkAtContainer(range)
  let links = linksInRange(range)
  links = link ? [link, ...links] : links
  return unique(links)
}

function linkAtContainer(range: Range): string | undefined {
  let parent = range.commonAncestorContainer as HTMLElement | null
  while (parent) {
    if (parent.tagName === "A") {
      return (parent as HTMLAnchorElement).href
    }
    parent = parent.parentElement
  }
}

function linksInRange(range: Range): string[] {
  const anchors = range.cloneContents().querySelectorAll("a")
  if (!anchors) {
    return []
  }
  const links = []
  for (const a of anchors) {
    links.push(a.href)
  }
  return links
}

/**
 * Find URLs in the selection, from both the hyperlinks and the text.
 * Hyperlinks to http(s) and data URLs are used, while only http(s) URLs are
 * searched in the text.
 * The text of a hyperlink is ignored in favor of its href, so that a link
 * whose text differs from its href (e.g. a shortened URL) counts as one URL.
 * @param {string} selectionText The selected text. URLs in the text are
 * searched in it rather than in the DOM, since it keeps the line breaks
 * between block elements (e.g. list items or lines in a code editor).
 * @returns {string[]} The normalized URLs without duplicates.
 */
export function urlsInSelection(selectionText: string): string[] {
  const selection = document.getSelection()
  if (
    !selection ||
    selection.rangeCount === 0 ||
    selection.isCollapsed ||
    isInputOrTextarea(document.activeElement)
  ) {
    return extractUrlsFromText(selectionText)
  }

  const range = selection.getRangeAt(0)

  // The whole selection is inside a hyperlink, so only its href is used.
  const container = toLinkUrl(linkAtContainer(range))
  if (container != null) {
    return [container]
  }

  // Clone the selected contents once to collect both the hrefs of the
  // hyperlinks and the URLs written in their text.
  const links: string[] = []
  const linkTextUrls: string[] = []
  range
    .cloneContents()
    .querySelectorAll("a")
    .forEach((a) => {
      const url = toLinkUrl(a.href)
      if (url == null) return
      links.push(url)
      linkTextUrls.push(...findUrlsInText(a.textContent ?? ""))
    })

  // Exclude the URLs written in the text of the hyperlinks from the URLs
  // found in the text, one occurrence each, so that the same URL written
  // elsewhere in the selection is still found.
  const textUrls = findUrlsInText(selectionText)
  linkTextUrls.forEach((url) => {
    const index = textUrls.indexOf(url)
    if (index !== -1) textUrls.splice(index, 1)
  })

  return unique([...links, ...textUrls])
}

export type ScreenSize = {
  width: number
  height: number
  left: number
  top: number
}

/**
 * Whether the node is inside an element marked with POPUP_DISABLED_ATTR,
 * where the extension must not show its popups.
 */
export const isInDisabledArea = (node: Node | null): boolean => {
  const elm = node instanceof Element ? node : node?.parentElement
  return elm?.closest(`[${POPUP_DISABLED_ATTR}]`) != null
}

/**
 * Whether the current selection is inside an element marked with
 * POPUP_DISABLED_ATTR, where the popup menu must not be shown.
 * A selection counts when either of its ends lies in such an element.
 */
export function isSelectionInDisabledArea(): boolean {
  const active = document.activeElement
  if (isInputOrTextarea(active)) {
    return isInDisabledArea(active)
  }
  const s = document.getSelection()
  if (s == null || s.rangeCount === 0) return false
  return isInDisabledArea(s.anchorNode) || isInDisabledArea(s.focusNode)
}

/**
 * Get the text of the selected range.
 * Also handles selections inside <input> and <textarea> elements,
 * which are not reflected by document.getSelection().
 * @returns {string} The text of the selected range.
 */
export function getSelectionText(): string {
  const active = document.activeElement
  if (isInputOrTextarea(active)) {
    const start = active.selectionStart ?? 0
    const end = active.selectionEnd ?? 0
    return active.value.slice(start, end).trim()
  }
  const s = document.getSelection()
  if (s != null && s.rangeCount > 0) {
    return s.toString().trim()
  }
  return ""
}

/**
 * The element the selection is in: the focused text field, or the element
 * where the selection starts. null without a selection.
 */
export function getSelectionElement(): Element | null {
  const active = document.activeElement
  if (isInputOrTextarea(active)) return active
  const s = document.getSelection()
  if (s == null || s.rangeCount === 0) return null
  const { startContainer, startOffset } = s.getRangeAt(0)
  if (startContainer.nodeType !== Node.ELEMENT_NODE) {
    return startContainer.parentElement
  }
  // The range starts between the children of an element, e.g. before a
  // text field that lost the focus to a menu item: the child after the
  // start is where the selection is, else the element itself.
  const child = startContainer.childNodes[startOffset]
  return child?.nodeType === Node.ELEMENT_NODE
    ? (child as Element)
    : (startContainer as Element)
}

export function getSelectionHtml(): string {
  const s = window.getSelection()
  if (s == null || s.rangeCount === 0) return ""
  const range = s.getRangeAt(0)
  if (range.collapsed) return ""
  const div = document.createElement("div")
  div.appendChild(range.cloneContents())
  return div.innerHTML.slice(0, PAGE_HTML_MAX_CHARS)
}

/**
 * Get the page's outer HTML, excluding the extension's own injected UI
 * containers (content script root and Command Hub root) so they aren't
 * sent along as page content.
 */
export function getPageHtml(): string {
  const clone = document.documentElement.cloneNode(true) as HTMLElement
  clone.querySelector(`#${APP_ID}`)?.remove()
  clone.querySelector(`#${APP_ID}-hub`)?.remove()
  return clone.outerHTML.slice(0, PAGE_HTML_MAX_CHARS)
}

/**
 * Find the anchor element from the specified element.
 *
 * @param {Element} elm The element to start searching.
 * @returns {Element} The anchor element.
 */
export function findAnchorElementFromParent(elm: Element): Element | undefined {
  if (elm == null) return undefined
  if (elm.nodeName === "body") return undefined
  if (
    elm.tagName?.toLowerCase() === "a" &&
    !isEmpty((elm as HTMLAnchorElement).href)
  )
    return elm
  return findAnchorElementFromParent(elm.parentElement as Element)
}

/**
 * Find the anchor element from the specified point.
 * @param {Point} p The point to start searching.
 * @returns {Element} The anchor element.
 */
export function findAnchorElementFromPoint(p: Point): Element | undefined {
  const elms = document.elementsFromPoint(p.x, p.y)
  return elms.find(
    (e) =>
      e.tagName.toLowerCase() === "a" &&
      !isEmpty((e as HTMLAnchorElement).href),
  )
}

/**
 * Find the anchor element from the specified point or clicked element.
 * @param {MouseEvent} e The mouse event.
 * @returns {Element} The anchor element.
 */
export function findAnchorElement(e: MouseEvent): Element | undefined {
  let elm = findAnchorElementFromPoint({ x: e.clientX, y: e.clientY })
  if (elm == null) {
    elm = findAnchorElementFromParent(e.target as Element)
  }
  return elm
}

/**
 * Find the link pressed by the mouse event, ignoring a link when the pressed
 * element belongs to another clickable element such as a button. A button
 * laid over a link (e.g. a card whose whole area is a link) is found by
 * `findAnchorElement` through `elementsFromPoint`, so it is excluded here.
 * @param {MouseEvent} e The mouse event.
 * @returns {Element} The anchor element.
 */
export function findPressedAnchorElement(e: MouseEvent): Element | undefined {
  const clickable = findClickableElement(e.target as Element)
  if (clickable != null && clickable.tagName.toLowerCase() !== "a") {
    return undefined
  }
  return findAnchorElement(e)
}

/**
 * Check if the element is an anchor element, or contained.
 *
 * @param {Point} p The point to start searching.
 * @returns {boolean} True if the element is an anchor element.
 */
export function isAnchorElementFromPoint(p: Point): boolean {
  return findAnchorElementFromPoint(p) != null
}

/**
 * Check if the element is a clickable element or contained.
 *
 * @param {HTMLElement} elm The element to check.
 * @returns {boolean} True if the element is clickable.
 */
export function isClickableElement(elm: Element | null): boolean {
  return findClickableElement(elm) != null
}

/**
 * Find the clickable element from the specified element.
 *
 * @param {Element} elm The element to start searching.
 * @returns {Element} The clickable element.
 */
export function findClickableElement(elm: Element | null): Element | null {
  if (elm == null) return null
  if (elm.nodeName === "body") return null
  if (elm instanceof Window) return null

  try {
    // check tagName
    const clickableTags = ["a", "button", "input"]
    if (
      clickableTags.includes(elm.tagName.toLowerCase()) &&
      !(elm as HTMLButtonElement).disabled
    ) {
      if (elm.tagName.toLowerCase() === "input") {
        const type = (elm as HTMLInputElement).type
        if (type === "button") {
          return elm
        }
      } else {
        return elm
      }
    }
  } catch (e) {
    console.debug(e)
    return null
  }

  // 3. check parent
  return findClickableElement(elm.parentElement)
}

export function getSelectorFromElement(el: Element): string {
  if (!(el instanceof Element)) return ""
  const path = []
  while (el.nodeType === Node.ELEMENT_NODE) {
    let selector = el.nodeName.toLowerCase()
    if (el.id) {
      selector += "#" + el.id
      path.unshift(selector)
      break
    } else {
      let sibling = el
      let nth = 1
      while ((sibling = sibling.previousElementSibling as Element)) {
        if (sibling.nodeName.toLowerCase() === selector) nth++
      }
      if (nth !== 1) selector += `:nth-of-type(${nth})`
    }
    path.unshift(selector)
    el = el.parentNode as Element
  }

  return path.join(" > ")
}

/**
 * Check if the xpath is valid.
 * @param {string} xpath The xpath to check.
 * @returns {boolean} True if the xpath is valid.
 */
export type XPath = string
export function isValidXPath(xpath: string): xpath is XPath {
  try {
    const evaluator = new XPathEvaluator()
    evaluator.createExpression(xpath, null)
    return true
  } catch {
    return false
  }
}

/**
 * Get the element by the specified xpath.
 * @param {string} path The xpath to find the element.
 * @returns {HTMLElement | null} The found element.
 */
export const getElementByXPath = (path: XPath): HTMLElement | null => {
  return document.evaluate(
    path,
    document,
    null,
    XPathResult.FIRST_ORDERED_NODE_TYPE,
    null,
  ).singleNodeValue as HTMLElement | null
}

/**
 * Get scrollable ancestors of the specified element.
 */
export function getScrollableAncestors(element: HTMLElement): HTMLElement[] {
  const scrollableAncestors: HTMLElement[] = []
  let parent = element.parentElement

  while (parent) {
    const style = window.getComputedStyle(parent)
    if (
      style.overflow.indexOf("scroll") >= 0 ||
      style.overflow.indexOf("auto") >= 0
    ) {
      scrollableAncestors.push(parent)
    }
    parent = parent.parentElement
  }

  return scrollableAncestors
}

export const isInputOrTextarea = (
  target: EventTarget | null,
): target is HTMLInputElement | HTMLTextAreaElement => {
  if (target == null) return false
  if (target instanceof HTMLInputElement) {
    return [
      "text",
      "url",
      "number",
      "search",
      "date",
      "datetime-local",
      "month",
      "week",
      "time",
    ].includes(target.type)
  }
  if (target instanceof HTMLTextAreaElement) {
    return true
  }
  return false
}

/**
 * Get the visual coordinates of the selection end position in an input/textarea element.
 * Uses the mirror div technique to accurately measure text position within form controls,
 * since Range.getBoundingClientRect() is not available for input/textarea.
 *
 * @param element The input or textarea element.
 * @returns {Point | null} The bottom-left coordinates of the selection end character.
 */
export function getInputSelectionEndPoint(
  element: HTMLInputElement | HTMLTextAreaElement,
): Point | null {
  // If no selection, return null
  if (element.selectionEnd === null) return null
  const caretPos =
    element.selectionDirection === "backward"
      ? (element.selectionStart ?? 0)
      : (element.selectionEnd ?? 0)
  const computed = window.getComputedStyle(element)

  // Create a mirror div with the same styling as the input/textarea
  const mirror = document.createElement("div")
  const stylesToCopy = [
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "letter-spacing",
    "text-transform",
    "word-spacing",
    "text-indent",
    "white-space",
    "line-height",
    "padding",
    "border",
    "box-sizing",
  ]
  stylesToCopy.forEach((style) => {
    mirror.style.setProperty(style, computed.getPropertyValue(style))
  })

  // Position off-screen so it doesn't affect layout
  mirror.style.position = "absolute"
  mirror.style.visibility = "hidden"
  mirror.style.top = "-9999px"
  mirror.style.left = "-9999px"
  mirror.style.width = computed.width
  mirror.style.height = computed.height
  mirror.style.overflow = "hidden"

  if (element instanceof HTMLTextAreaElement) {
    mirror.style.wordWrap = computed.wordWrap || "break-word"
    mirror.style.whiteSpace = "pre-wrap"
  } else {
    mirror.style.whiteSpace = "nowrap"
  }

  document.body.appendChild(mirror)
  try {
    // Copy text up to selectionEnd, then add a marker span
    mirror.textContent = element.value.substring(0, caretPos)
    const marker = document.createElement("span")
    marker.textContent = "\u200B" // Zero-width space as position marker
    mirror.appendChild(marker)

    const markerRect = marker.getBoundingClientRect()
    const inputRect = element.getBoundingClientRect()
    const mirrorRect = mirror.getBoundingClientRect()

    // markerRect is off-screen, so compute its offset within the mirror
    // and apply that offset to the actual input element's position.
    // Subtract scrollLeft/scrollTop to account for scrolled content inside the input.
    const x =
      inputRect.left + (markerRect.left - mirrorRect.left) - element.scrollLeft
    // Use markerRect.bottom (bottom of the character line) so the popup appears below the selection.
    const y =
      inputRect.top + (markerRect.bottom - mirrorRect.top) - element.scrollTop

    return { x, y }
  } finally {
    document.body.removeChild(mirror)
  }
}

/**
 * Find the contenteditable root element containing the given node.
 */
function findContentEditableRoot(node: Node): HTMLElement | null {
  let current: Node | null = node
  while (current) {
    if (
      current instanceof HTMLElement &&
      current.isContentEditable &&
      (current.getAttribute("contenteditable") === "true" ||
        current.getAttribute("contenteditable") === "")
    ) {
      return current
    }
    current = current.parentNode
  }
  return null
}

/**
 * Find the equivalent node in a cloned DOM tree by traversing the same
 * child-index path from the root.
 */
function findEquivalentNode(
  originalRoot: Node,
  cloneRoot: Node,
  target: Node,
): Node | null {
  const path: number[] = []
  let current: Node | null = target
  while (current && current !== originalRoot) {
    const parent: Node | null = current.parentNode
    if (!parent) return null
    const index = Array.from(parent.childNodes).indexOf(current as ChildNode)
    path.unshift(index)
    current = parent
  }
  if (current !== originalRoot) return null

  let cloneNode: Node = cloneRoot
  for (const idx of path) {
    if (idx >= cloneNode.childNodes.length) return null
    cloneNode = cloneNode.childNodes[idx]
  }
  return cloneNode
}

/**
 * Measure the caret position by inserting a marker into an off-screen clone
 * of the contenteditable element, avoiding mutations to the live DOM.
 */
function measurePositionInClone(
  editableRoot: HTMLElement,
  focusNode: Node,
  focusOffset: number,
): Point | null {
  const clone = editableRoot.cloneNode(true) as HTMLElement
  const computed = window.getComputedStyle(editableRoot)

  // Position off-screen so it doesn't affect layout
  clone.style.position = "absolute"
  clone.style.visibility = "hidden"
  clone.style.top = "-9999px"
  clone.style.left = "-9999px"
  clone.style.width = computed.width
  clone.style.height = computed.height
  clone.style.overflow = "hidden"

  document.body.appendChild(clone)
  try {
    const cloneNode = findEquivalentNode(editableRoot, clone, focusNode)
    if (!cloneNode) return null

    const cloneRange = document.createRange()
    cloneRange.setStart(cloneNode, focusOffset)
    cloneRange.setEnd(cloneNode, focusOffset)

    const span = document.createElement("span")
    span.textContent = "\u200B"
    cloneRange.insertNode(span)
    const spanRect = span.getBoundingClientRect()

    if (spanRect.width === 0 && spanRect.height === 0) {
      return null
    }

    // Convert clone coordinates back to original element coordinates
    const cloneRect = clone.getBoundingClientRect()
    const origRect = editableRoot.getBoundingClientRect()
    const x = origRect.left + (spanRect.left - cloneRect.left)
    const y = origRect.top + (spanRect.bottom - cloneRect.top)

    return { x, y }
  } finally {
    document.body.removeChild(clone)
  }
}

/**
 * Get the visual coordinates of the selection end position in a contenteditable element.
 * Uses the Range API to accurately measure the position of the selection end.
 *
 * @returns {Point | null} The bottom-left coordinates of the selection end position.
 */
export function getEditableSelectionEndPoint(): Point | null {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return null
  }

  // Collapse to selection end to get the end position coordinates
  const range = selection.getRangeAt(0)
  const endRange = range.cloneRange()

  if (!selection.focusNode) return null
  endRange.setStart(selection.focusNode, selection.focusOffset)
  endRange.setEnd(selection.focusNode, selection.focusOffset)

  const rect = endRange.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) {
    // Fallback: measure position without mutating the live DOM.
    // Use an off-screen clone of the contenteditable element to avoid
    // triggering MutationObservers or framework re-renders.
    const focusNode = selection.focusNode!
    const focusOffset = selection.focusOffset
    const editableRoot = findContentEditableRoot(focusNode)
    if (!editableRoot) return null

    return measurePositionInClone(editableRoot, focusNode, focusOffset)
  }

  return { x: rect.left, y: rect.bottom }
}

/**
 * check if the node is a HtmlElment.
 * @param {Node} node The node to check.
 * @returns {boolean} True if the node is a document node.
 */
export const isHtmlElement = (node: unknown): node is HTMLElement => {
  return node instanceof HTMLElement
}

/**
 * check if the node is a text node.
 * @param {Node} node The node to check.
 * @returns {boolean} True if the node is a text node.
 */
export const isTextNode = (node: unknown): node is Text => {
  if (node == null) return false
  if (!(node instanceof Node)) return false
  return node.nodeType === Node.TEXT_NODE
}

export const isInput = (e: unknown): e is HTMLInputElement => {
  return e instanceof HTMLInputElement
}

export const isTextarea = (e: unknown): e is HTMLTextAreaElement => {
  return e instanceof HTMLTextAreaElement
}

export const isEditable = (e: unknown): boolean => {
  if (!(e instanceof HTMLElement)) return false
  return e?.isContentEditable
}

/**
 * Get the editing host of a node: the outermost element of the editable
 * region the node is in, which an editor (ProseMirror, Lexical, Quill, ...)
 * owns as a whole. The elements inside it (paragraphs, placeholders) are
 * rebuilt by the editor as the text changes.
 * The search stops at the body, which is the host in design mode.
 * Unlike findContentEditableRoot, which looks for the nearest element with a
 * contenteditable attribute to copy for measuring the caret, this returns the
 * element that the whole editor is.
 * @param {unknown} node The node to get the editing host of.
 * @returns {HTMLElement | null} The editing host, or null if the node is not
 *   in editable content (including a contenteditable="false" part of it).
 */
export const getEditingHost = (node: unknown): HTMLElement | null => {
  const element = isTextNode(node) ? node.parentElement : node
  if (!isEditable(element)) return null
  let host = element as HTMLElement
  while (host !== host.ownerDocument.body && isEditable(host.parentElement)) {
    host = host.parentElement as HTMLElement
  }
  return host
}

/**
 * Get the focus node of the event.
 * @param {Event} e The event to get the focus node.
 * @returns {HTMLElement | null} The focus node.
 */
export const getFocusNode = (e: Event): HTMLElement | null => {
  const s = window.getSelection()
  if (isInputOrTextarea(e.target)) {
    return e.target
  } else if (isHtmlElement(s?.focusNode)) {
    return s.focusNode
  } else if (
    isTextNode(s?.focusNode) &&
    isHtmlElement(s.focusNode.parentNode)
  ) {
    return s.focusNode.parentNode
  } else if (isHtmlElement(e.target)) {
    return e.target
  }
  return null
}

/**
 * check if the node is an SVG element.
 * @param {Element} element The node to check.
 * @returns {boolean} True if the node is an SVG element.
 */
export const isSvgElement = (element: Element): boolean => {
  return element.namespaceURI === "http://www.w3.org/2000/svg"
}

/**
 * Wait until DOM updates have settled.
 * @returns {Promise<boolean>} True if the DOM change is settled.
 */
export const debounceDOMChange = (name: string): Promise<boolean> => {
  let mutationTimeout: number
  let noChangeTimeout: number
  let timeout: number
  return new Promise((resolve) => {
    const observer = new MutationObserver((_mutations, obs) => {
      clearTimeout(mutationTimeout)
      clearTimeout(noChangeTimeout)
      mutationTimeout = window.setTimeout(() => {
        resolve(true)
        obs.disconnect()
        clearTimeout(timeout)
      }, 40)
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    })
    noChangeTimeout = window.setTimeout(() => {
      resolve(true)
      observer.disconnect()
      clearTimeout(mutationTimeout)
      clearTimeout(timeout)
    }, 200)
    timeout = window.setTimeout(() => {
      console.warn("timeout debounce DOM Changing", name)
      resolve(false)
      observer.disconnect()
      clearTimeout(mutationTimeout)
      clearTimeout(noChangeTimeout)
    }, PAGE_ACTION_RENDER_WAIT_MAX)
  })
}

/**
 * Get the Xpath of the element.
 * @param {Element} element The element to get the xpath.
 * @returns {string} The xpath of the element.
 */
export function getXPath(element: Element): string {
  if (!(element instanceof Element)) {
    return ""
  }
  if (isSvgElement(element)) {
    element = element.parentElement as Element
  }

  // List of attributes that can uniquely identify an element.
  const uniqueAttributes = [
    "name",
    "role",
    "aria-label",
    "aria-labelledby",
    "test-id",
    "id",
    "placeholder",
  ]

  // Check if there is an attribute that can uniquely identify the element.
  let uniqueAttribute: string | null = null
  let uniqueElement: Element | null = null
  for (
    let cur = element;
    cur && cur.nodeType === Node.ELEMENT_NODE;
    cur = cur.parentNode as Element
  ) {
    for (const attr of uniqueAttributes) {
      if (cur.hasAttribute(attr)) {
        const value = cur.getAttribute(attr)
        if (value == null || value.startsWith(":")) continue
        if (document.querySelectorAll(`[${attr}="${value}"]`).length === 1) {
          uniqueAttribute = attr
          uniqueElement = cur
          break
        }
      }
    }
    if (uniqueElement) {
      break
    }
  }

  if (uniqueElement && uniqueAttribute) {
    // Generate a normal path from the part
    // where the unique attribute can be uniquely identified.
    let xpath = `//*[@${uniqueAttribute}="${uniqueElement.getAttribute(uniqueAttribute)}"]`
    const path = getPath(element, uniqueElement)
    if (path.length > 0) {
      xpath += "/" + path.join("/")
    }
    return xpath
  } else {
    // Generate a normal node path
    // if the element cannot be uniquely identified.
    let xpath = ""
    const path = getPath(element)
    xpath += "/" + path.join("/")
    return xpath
  }
}

function getPath(elm: Element, uniqueElement?: Element): string[] {
  const path = []
  while (elm.nodeType === Node.ELEMENT_NODE && elm !== uniqueElement) {
    let index = 0
    let hasSiblings = false
    let sibling = elm as Node | null
    const nodeName = elm.nodeName.toLowerCase()

    // Check if the element has siblings.
    while (sibling) {
      if (
        sibling.nodeType === Node.ELEMENT_NODE &&
        sibling.nodeName.toLowerCase() === nodeName &&
        sibling !== elm
      ) {
        hasSiblings = true
        break
      }
      sibling = sibling.previousSibling
    }

    // Find position.
    if (hasSiblings && elm.parentNode) {
      const children = Array.from(elm.parentNode.children)
      index = children
        .filter((c) => c.nodeName.toLowerCase() === nodeName)
        .indexOf(elm)
    }

    path.unshift(hasSiblings ? `${nodeName}[${index + 1}]` : nodeName)
    elm = elm.parentNode as Element
  }
  return path
}

export {
  inputContentEditable,
  inputTextControl,
  isFreeTextControl,
  clearInput,
  clearLeftoverInput,
  setTextControlValue,
  isTextControl,
  isNonTextInput,
  setChosenValue,
  enteredTextNodes,
  hasEnteredText,
} from "./inputUtils"
