/**
 * Input and text replacement utilities
 */
import { sleep } from "../../lib/utils"
import { isEditable } from "."

/**
 * Text up to this number of lines is entered line by line, at a pace that the
 * page can follow. Longer text is entered without waiting between the lines.
 */
export const PACED_INPUT_MAX_LINES = 20

const isLongText = (lines: string[]) => lines.length > PACED_INPUT_MAX_LINES

/**
 * Lets the page handle what was entered so far, without the minimum delay of
 * setTimeout, which is much longer in a background tab. Editors read the
 * entered text from the DOM in a microtask, so this is enough for them.
 */
const yieldToPage = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })

/**
 * Input text into a contenteditable element line by line, with delays.
 * Long text (see PACED_INPUT_MAX_LINES) is input without the delays.
 *
 * @param el The contenteditable element to input text into.
 * @param value The text to input, with '\n' for line breaks.
 * @param interval The delay in milliseconds between line breaks; 0 for none.
 * @param nodeAtCaret Optional node to set caret position for the first insertion.
 * @param legacyMode If true, uses document.execCommand for text insertion (for compatibility with certain sites). Default is false.
 *
 * @return {Promise<boolean>} True if input was successful, false if the element is not editable.
 * */
export async function inputContentEditable(
  el: HTMLElement,
  value: string,
  interval: number,
  nodeAtCaret?: Node | null,
  legacyMode = false,
): Promise<boolean> {
  if (!isEditable(el)) return false
  el.focus()

  const values = value.split("\n")
  const wait = async () => {
    if (interval <= 0) return
    await (isLongText(values) ? yieldToPage() : sleep(interval / 2))
  }
  if (legacyMode) {
    // Use LegacyMode when range.insertNode is not reflected in a contentEditable element.
    for (const [idx, val] of values.entries()) {
      document.execCommand("insertText", false, val)
      if (idx < values.length - 1) {
        // For all but the last line, simulate Shift+Enter for line break
        await wait()
        await typeShiftEnter(el)
        await wait()
      }
    }
  } else {
    for (const [idx, val] of values.entries()) {
      const selection = window.getSelection()
      if (selection) {
        let range: Range
        if (selection.rangeCount > 0) {
          range = selection.getRangeAt(0)
        } else {
          // In gemini, rangeCount is 0 initially.
          range = document.createRange()
        }

        // If nodeAtCaret is provided, set the range to the end of that node
        // to insert text at the caret position.
        if (nodeAtCaret && el.contains(nodeAtCaret)) {
          let n = nodeAtCaret
          if (n.nodeType === 1) {
            n = n.childNodes[0]
          }
          if (n.nodeType === 3) {
            range.setStart(n, nodeAtCaret.textContent?.length || 0)
            range.setEnd(n, nodeAtCaret.textContent?.length || 0)
          }
          nodeAtCaret = undefined // Only use nodeAtCaret for the first insertion
        }

        // Insert text node at caret position
        const node = document.createTextNode(val)
        range.insertNode(node)

        // Move caret to end of inserted text node
        const lastOffset = node.length
        range.setStart(node, lastOffset)
        range.setEnd(node, lastOffset)
        selection.removeAllRanges()
        selection.addRange(range)
      }

      if (idx < values.length - 1) {
        // For all but the last line, simulate Shift+Enter for line break
        await wait()
        await typeShiftEnter(el)
        await wait()
      }
    }

    // Dispatch InputEvent to notify frameworks of the text change
    const inputEvent = new InputEvent("input", {
      inputType: "insertText",
      data: value,
      bubbles: true,
      cancelable: false,
    })
    el.dispatchEvent(inputEvent)
  }

  return true
}

/**
 * Simulate typing Shift+Enter key event on an element.
 */
async function typeShiftEnter(node: Node): Promise<void> {
  const down = new KeyboardEvent("keydown", {
    key: "Enter",
    code: "Enter",
    keyCode: 13,
    shiftKey: true,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    bubbles: true,
    cancelable: true,
  })
  node.dispatchEvent(down)

  // Dispatch InputEvent to notify frameworks (e.g., Lexical) of the line break
  const inputEvent = new InputEvent("input", {
    inputType: "insertLineBreak",
    bubbles: true,
    cancelable: false,
  })
  node.dispatchEvent(inputEvent)
}

export const isTextControl = (
  el: Element,
): el is HTMLTextAreaElement | HTMLInputElement =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement

/** Input types whose value is chosen rather than typed as text. */
const NON_TEXT_INPUT_TYPES = [
  "range",
  "color",
  "date",
  "datetime-local",
  "month",
  "week",
  "time",
]

/**
 * Input types whose value is not text entered by the user, so there is no
 * leftover text to clear.
 */
const NON_TYPED_INPUT_TYPES = [
  "checkbox",
  "radio",
  "file",
  "hidden",
  "button",
  "submit",
  "reset",
  "image",
]

/**
 * Whether the element takes a chosen value (select, date, color, ...)
 * instead of typed text.
 */
export const isNonTextInput = (
  el: Element,
): el is HTMLSelectElement | HTMLInputElement =>
  el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement && NON_TEXT_INPUT_TYPES.includes(el.type))

/**
 * Replace the value of a select or non-text input (date, color, ...) and
 * notify listeners. The value is chosen, not typed, so it is never appended.
 * Doesn't depend on focus, so it works in background tabs too.
 *
 * @returns false when the element rejects the value (no option of a select
 * matches it, or a date input can't parse it); the previous value is kept and
 * no event is fired.
 */
export const setChosenValue = (
  el: HTMLSelectElement | HTMLInputElement,
  value: string,
): boolean => {
  const prev = el.value
  // Set via the prototype setter so that frameworks tracking the instance
  // property (React) notice the change and handle the events below.
  const proto =
    el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set
  if (setter) setter.call(el, value)
  else el.value = value
  // A rejected value leaves no option selected / an empty date.
  if (value !== "" && el.value === "") {
    if (setter) setter.call(el, prev)
    else el.value = prev
    return false
  }
  // Browsers fire input then change on both selects and inputs.
  el.dispatchEvent(new Event("input", { bubbles: true }))
  el.dispatchEvent(new Event("change", { bubbles: true }))
  return true
}

/**
 * Placeholders drawn with CSS (Quill's `.ql-blank::before`, ProseMirror's
 * `[data-placeholder]::before`, ...) are not part of textContent anyway;
 * placeholder nodes that some editors render inside the editable element
 * are non-editable or hidden from assistive technology.
 */
const PLACEHOLDER_SELECTOR = "[contenteditable='false'], [aria-hidden='true']"

/**
 * Text nodes of a contenteditable that hold the entered text, excluding
 * placeholder nodes.
 */
export const enteredTextNodes = (el: Element): Text[] => {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const placeholder = n.parentElement?.closest(PLACEHOLDER_SELECTOR)
    if (!placeholder || !el.contains(placeholder)) nodes.push(n as Text)
  }
  return nodes
}

/**
 * Set the value through the prototype setter, which frameworks that track
 * the instance property (React) notice, then notify them with an input
 * event. Doesn't depend on focus, so it works in background tabs too.
 * @param data The text that was entered, when it is only a part of the value.
 */
export const setTextControlValue = (
  el: HTMLTextAreaElement | HTMLInputElement,
  value: string,
  data: string = value,
) => {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value)
  el.dispatchEvent(
    new InputEvent("input", {
      inputType: value ? "insertText" : "deleteContentBackward",
      data: value ? data : null,
      bubbles: true,
    }),
  )
}

/** Input types that hold free text, which can be entered by the line. */
const FREE_TEXT_INPUT_TYPES = [
  "text",
  "search",
  "url",
  "tel",
  "password",
  "email",
]

/**
 * Whether the element is a text control that holds free text. Others, e.g.
 * a number input, accept only some of the characters typed.
 */
export const isFreeTextControl = (
  el: Element,
): el is HTMLTextAreaElement | HTMLInputElement =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && FREE_TEXT_INPUT_TYPES.includes(el.type))

/** Insert text at the caret, replacing the selection, as typing does. */
const insertAtCaret = (
  el: HTMLTextAreaElement | HTMLInputElement,
  text: string,
) => {
  const { value, maxLength } = el
  // null for the types without a caret position, e.g. email.
  const start = el.selectionStart ?? value.length
  const end = el.selectionEnd ?? value.length
  // The limit applies to the user's input only, not to a value set by script.
  const room = maxLength < 0 ? Infinity : maxLength - value.length + end - start
  const inserted = text.slice(0, Math.max(0, room))
  if (inserted === "") return
  setTextControlValue(
    el,
    value.slice(0, start) + inserted + value.slice(end),
    inserted,
  )
  if (el.selectionStart != null) {
    const caret = start + inserted.length
    el.setSelectionRange(caret, caret)
  }
}

/**
 * Input text into a text control line by line, or at once when it is long
 * (see PACED_INPUT_MAX_LINES). Each part comes with one pair of key events,
 * for pages that react to the keys, e.g. to show suggestions.
 *
 * @param interval The delay in milliseconds between lines.
 */
export async function inputTextControl(
  el: HTMLTextAreaElement | HTMLInputElement,
  value: string,
  interval: number,
): Promise<void> {
  if (el.disabled || el.readOnly) return
  // The value of a textarea has "\n" only, and an input drops line breaks.
  const text =
    el instanceof HTMLTextAreaElement
      ? value.replace(/\r\n?/g, "\n")
      : value.replace(/[\r\n]/g, "")
  // Each line keeps its line break.
  const lines = text.split(/(?<=\n)/)
  const parts = isLongText(lines) ? [text] : lines
  for (const [idx, part] of parts.entries()) {
    if (idx > 0) await sleep(interval)
    // Not "Enter" for a line break: it would submit the text in a chat.
    const init = { key: part.slice(-1), bubbles: true, cancelable: true }
    el.dispatchEvent(new KeyboardEvent("keydown", init))
    insertAtCaret(el, part)
    el.dispatchEvent(new KeyboardEvent("keyup", init))
  }
  // The browser does not fire it on blur for a value set by script.
  el.dispatchEvent(new Event("change", { bubbles: true }))
}

/** Whether the node is a placeholder or holds one, so it must be kept. */
const holdsPlaceholder = (node: Node): boolean =>
  node instanceof Element &&
  (node.matches(PLACEHOLDER_SELECTOR) ||
    node.querySelector(PLACEHOLDER_SELECTOR) != null)

/**
 * Remove the text entered in an input.
 * execCommand("delete") on a selection is ignored by Lexical, so the text
 * nodes are emptied directly and the editor is notified with an input event;
 * editors sync their state from the DOM on it (verified on Perplexity).
 * The emptied blocks (p, li, ...) are removed as well, otherwise a multi-line
 * text leaves blank lines / list items behind; the editor rebuilds its empty
 * block by itself. Placeholder nodes are left untouched.
 */
export const clearInput = (el: Element) => {
  if (isTextControl(el)) {
    setTextControlValue(el, "")
    return
  }
  for (const node of enteredTextNodes(el)) node.data = ""
  for (const child of Array.from(el.childNodes)) {
    if (!holdsPlaceholder(child)) child.remove()
  }
  el.dispatchEvent(
    new InputEvent("input", {
      inputType: "deleteContentBackward",
      bubbles: true,
    }),
  )
}

/**
 * Whether the input holds text entered by the user (or restored by the page).
 * Whitespace-only text nodes are part of the editor structure, not entered
 * text, and placeholders are ignored.
 */
export const hasEnteredText = (el: Element): boolean => {
  if (isTextControl(el)) return el.value !== ""
  return enteredTextNodes(el).some((node) => node.data.trim() !== "")
}

/**
 * Clear text left in the input, as a best effort: does nothing when the input
 * is empty, so an editor's structure is not touched needlessly, and skips
 * elements that do not hold typed text.
 */
export const clearLeftoverInput = (el: Element) => {
  if (isNonTextInput(el)) return
  // Checkbox, radio, file, ... keep a fixed value, not typed text.
  if (el instanceof HTMLInputElement && NON_TYPED_INPUT_TYPES.includes(el.type))
    return
  if (!isTextControl(el) && !isEditable(el)) return
  if (hasEnteredText(el)) clearInput(el)
}
