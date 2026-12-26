import { describe, it, expect, vi, afterEach, beforeEach } from "vitest"
import {
  inputContentEditable,
  inputTextControl,
  PACED_INPUT_MAX_LINES,
  clearInput,
  clearLeftoverInput,
  hasEnteredText,
  setChosenValue,
  setTextControlValue,
} from "../inputUtils"

/**
 * Helper: create a contenteditable div with selection set inside it.
 */
function createEditableDiv(): HTMLDivElement {
  const div = document.createElement("div")
  div.contentEditable = "true"
  Object.defineProperty(div, "isContentEditable", { value: true })
  document.body.appendChild(div)

  // Set selection inside the div so insertNode works in jsdom
  const range = document.createRange()
  range.selectNodeContents(div)
  range.collapse(false)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)

  return div
}

describe("inputContentEditable", () => {
  beforeEach(() => {
    // jsdom does not implement execCommand, so we define it for legacy mode tests
    if (!document.execCommand) {
      document.execCommand = vi.fn().mockReturnValue(true)
    }
  })

  afterEach(() => {
    document.body.innerHTML = ""
    window.getSelection()?.removeAllRanges()
    vi.restoreAllMocks()
  })

  it("ICE-01: 正常系: 非編集可能要素に対してfalseを返す", async () => {
    const div = document.createElement("div")
    document.body.appendChild(div)
    const result = await inputContentEditable(div, "hello", 0)
    expect(result).toBe(false)
  })

  it("ICE-02: 正常系: contenteditable要素にテキストを入力できる", async () => {
    const div = createEditableDiv()
    const result = await inputContentEditable(div, "hello", 0)
    expect(result).toBe(true)
    expect(div.textContent).toBe("hello")
  })

  it("ICE-03: 正常系: 改行を含むテキストでShift+Enterが発火される", async () => {
    const div = createEditableDiv()
    const events: string[] = []
    div.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.shiftKey) {
        events.push("shift+enter")
      }
    })

    await inputContentEditable(div, "line1\nline2\nline3", 0)
    expect(events).toEqual(["shift+enter", "shift+enter"])
  })

  it("ICE-04: 正常系: legacyModeでexecCommandが使用される", async () => {
    const div = createEditableDiv()
    const execSpy = vi.spyOn(document, "execCommand").mockReturnValue(true)

    await inputContentEditable(div, "hello", 0, null, true)
    expect(execSpy).toHaveBeenCalledWith("insertText", false, "hello")
  })

  it("ICE-05: 正常系: 入力後にInputEvent(insertText)がdispatchされる", async () => {
    const div = createEditableDiv()
    const events: InputEvent[] = []
    div.addEventListener("input", (e) => {
      events.push(e as InputEvent)
    })

    await inputContentEditable(div, "hello", 0)

    const insertTextEvents = events.filter((e) => e.inputType === "insertText")
    expect(insertTextEvents.length).toBe(1)
    expect(insertTextEvents[0].data).toBe("hello")
    expect(insertTextEvents[0].bubbles).toBe(true)
    expect(insertTextEvents[0].cancelable).toBe(false)
  })

  it("ICE-06: 正常系: 改行時にInputEvent(insertLineBreak)がdispatchされる", async () => {
    const div = createEditableDiv()
    const events: InputEvent[] = []
    div.addEventListener("input", (e) => {
      events.push(e as InputEvent)
    })

    await inputContentEditable(div, "line1\nline2", 0)

    const lineBreakEvents = events.filter(
      (e) => e.inputType === "insertLineBreak",
    )
    expect(lineBreakEvents.length).toBe(1)
    expect(lineBreakEvents[0].bubbles).toBe(true)
    expect(lineBreakEvents[0].cancelable).toBe(false)
  })

  it("ICE-07: 正常系: nodeAtCaretを指定するとキャレット位置にテキストが挿入される", async () => {
    const div = createEditableDiv()
    const existingText = document.createTextNode("existing")
    div.appendChild(existingText)

    // Set selection at end of existing text
    const selection = window.getSelection()!
    const range = document.createRange()
    range.setStart(existingText, existingText.length)
    range.setEnd(existingText, existingText.length)
    selection.removeAllRanges()
    selection.addRange(range)

    const result = await inputContentEditable(div, "new", 0, existingText)
    expect(result).toBe(true)
    expect(div.textContent).toContain("new")
  })

  it("ICE-08: 正常系: nodeAtCaretが要素ノードの場合、子テキストノードが使用される", async () => {
    const div = createEditableDiv()
    const span = document.createElement("span")
    span.textContent = "inner"
    div.appendChild(span)

    // Set selection inside div
    const selection = window.getSelection()!
    const range = document.createRange()
    range.selectNodeContents(div)
    range.collapse(false)
    selection.removeAllRanges()
    selection.addRange(range)

    const result = await inputContentEditable(div, "appended", 0, span)
    expect(result).toBe(true)
  })

  it("ICE-09: 正常系: selectionのrangeCountが0の場合、新しいRangeが作成される", async () => {
    const div = createEditableDiv()

    // Mock selection with rangeCount 0 to exercise createRange branch
    const createdRange = document.createRange()
    createdRange.selectNodeContents(div)
    createdRange.collapse(false)
    const createRangeSpy = vi
      .spyOn(document, "createRange")
      .mockReturnValue(createdRange)
    const mockSelection = {
      rangeCount: 0,
      getRangeAt: vi.fn(),
      removeAllRanges: vi.fn(),
      addRange: vi.fn(),
    } as unknown as Selection
    vi.spyOn(window, "getSelection").mockReturnValue(mockSelection)

    const result = await inputContentEditable(div, "hello", 0)
    expect(result).toBe(true)
    expect(createRangeSpy).toHaveBeenCalled()
  })

  it("ICE-10: 正常系: legacyModeで改行を含むテキストの入力", async () => {
    const div = createEditableDiv()
    const execSpy = vi.spyOn(document, "execCommand").mockReturnValue(true)

    await inputContentEditable(div, "line1\nline2", 0, null, true)
    expect(execSpy).toHaveBeenCalledWith("insertText", false, "line1")
    expect(execSpy).toHaveBeenCalledWith("insertText", false, "line2")
  })

  it("ICE-11: 正常系: 空文字列の入力でtrueを返す", async () => {
    const div = createEditableDiv()
    const result = await inputContentEditable(div, "", 0)
    expect(result).toBe(true)
  })

  it("ICE-12: 正常系: nullのnodeAtCaretは無視される", async () => {
    const div = createEditableDiv()
    const result = await inputContentEditable(div, "hello", 0, null)
    expect(result).toBe(true)
    expect(div.textContent).toBe("hello")
  })
})

const textOfLines = (count: number) =>
  Array.from({ length: count }, (_, i) => `line ${i}`).join("\n")

describe("inputContentEditable (pace)", () => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ""
  })

  it("ICE-13: 正常系: 長いテキストは行間の待ち時間なしで入力する", async () => {
    // The timers never fire, so waiting for one would time the test out.
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    const div = createEditableDiv()
    const lineBreaks = vi.fn()
    div.addEventListener("keydown", lineBreaks)

    await inputContentEditable(div, textOfLines(PACED_INPUT_MAX_LINES + 1), 10)

    expect(lineBreaks).toHaveBeenCalledTimes(PACED_INPUT_MAX_LINES)
    expect(div.textContent).toContain(`line ${PACED_INPUT_MAX_LINES}`)
  })
})

describe("inputTextControl", () => {
  const create = <T extends "input" | "textarea">(tag: T, value = "") => {
    const el = document.createElement(tag)
    el.value = value
    document.body.appendChild(el)
    const inputs: (string | null)[] = []
    el.addEventListener("input", (e) => inputs.push((e as InputEvent).data))
    return { el, inputs }
  }

  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("ITC-01: 正常系: 1行ずつ入力する", async () => {
    const { el, inputs } = create("textarea")
    await inputTextControl(el, "first\n\nlast", 0)
    expect(el.value).toBe("first\n\nlast")
    expect(inputs).toEqual(["first\n", "\n", "last"])
  })

  it("ITC-02: 境界値: 上限の行数までは1行ずつ、超えると一度に入力する", async () => {
    const paced = create("textarea")
    await inputTextControl(paced.el, textOfLines(PACED_INPUT_MAX_LINES), 0)
    expect(paced.inputs).toHaveLength(PACED_INPUT_MAX_LINES)

    const long = create("textarea")
    const text = textOfLines(PACED_INPUT_MAX_LINES + 1)
    await inputTextControl(long.el, text, 0)
    expect(long.inputs).toEqual([text])
    expect(long.el.value).toBe(text)
  })

  it("ITC-03: 正常系: カーソル位置に入力し、選択範囲は置き換える", async () => {
    const { el } = create("textarea", "Hello old world")
    el.setSelectionRange(6, 9)
    await inputTextControl(el, "a\nb", 0)
    expect(el.value).toBe("Hello a\nb world")
    expect(el.selectionStart).toBe(9)
  })

  it("ITC-04: 正常系: カーソル位置を持たない入力欄では末尾に入力する", async () => {
    const { el } = create("input")
    el.type = "email"
    el.value = "me@"
    await inputTextControl(el, "example.com", 0)
    expect(el.value).toBe("me@example.com")
  })

  it("ITC-05: 正常系: 1行の入力欄では改行を除く", async () => {
    const { el, inputs } = create("input")
    await inputTextControl(el, "a\r\nb", 0)
    expect(el.value).toBe("ab")
    expect(inputs).toEqual(["ab"])
  })

  it("ITC-06: 境界値: maxLength を超える分は入力しない", async () => {
    const { el } = create("input", "abc")
    el.maxLength = 5
    el.setSelectionRange(3, 3)
    await inputTextControl(el, "defg", 0)
    expect(el.value).toBe("abcde")
  })

  it("ITC-07: 異常系: 読み取り専用の入力欄には入力しない", async () => {
    const { el, inputs } = create("input", "abc")
    el.readOnly = true
    await inputTextControl(el, "d", 0)
    expect(el.value).toBe("abc")
    expect(inputs).toEqual([])
  })

  it("ITC-08: 正常系: Enter を含まないキーイベントと change を通知する", async () => {
    const { el } = create("textarea")
    const events: string[] = []
    for (const type of ["keydown", "keyup"] as const) {
      el.addEventListener(type, (e) => events.push(`${type}:${e.key}`))
    }
    el.addEventListener("change", () => events.push("change"))
    await inputTextControl(el, "a\nb", 0)
    expect(events).toEqual([
      "keydown:\n",
      "keyup:\n",
      "keydown:b",
      "keyup:b",
      "change",
    ])
  })
})

describe("clearInput", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("empties a textarea and notifies listeners", () => {
    const textarea = document.createElement("textarea")
    textarea.value = "restored prompt"
    document.body.appendChild(textarea)
    const onInput = vi.fn()
    textarea.addEventListener("input", onInput)

    clearInput(textarea)

    expect(textarea.value).toBe("")
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it("empties entered text of a contenteditable but keeps placeholders", () => {
    const div = document.createElement("div")
    div.innerHTML =
      '<p>restored prompt</p><span contenteditable="false">Ask anything</span>'
    document.body.appendChild(div)

    clearInput(div)

    expect(div.querySelector("p")).toBeNull()
    expect(div.querySelector("span")?.textContent).toBe("Ask anything")
  })

  it("empties an input element", () => {
    const input = document.createElement("input")
    input.value = "restored prompt"
    document.body.appendChild(input)

    clearInput(input)

    expect(input.value).toBe("")
  })

  it("removes every emptied paragraph and skips aria-hidden placeholders", () => {
    const div = document.createElement("div")
    div.innerHTML =
      '<p>first</p><p><br></p><p>second</p><span aria-hidden="true">Ask anything</span>'
    document.body.appendChild(div)
    const onInput = vi.fn()
    div.addEventListener("input", onInput)

    clearInput(div)

    expect(div.querySelectorAll("p")).toHaveLength(0)
    expect(div.querySelector("span")?.textContent).toBe("Ask anything")
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it("removes emptied list items", () => {
    const div = document.createElement("div")
    div.innerHTML =
      "<p>intro</p><ul><li><p>one</p></li><li><p>two</p></li></ul>"
    document.body.appendChild(div)

    clearInput(div)

    expect(div.childNodes).toHaveLength(0)
  })

  it("leaves the caret inside the input so that the next text is typed into it", async () => {
    const div = createEditableDiv()
    div.innerHTML = "<p>first</p><p>second</p>"
    // Caret inside a block that is about to be removed.
    const range = document.createRange()
    range.selectNodeContents(div.querySelector("p:last-child")!)
    range.collapse(false)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    clearInput(div)
    await inputContentEditable(div, "new prompt", 0)

    expect(div.textContent).toBe("new prompt")
  })

  it("keeps a block that holds a placeholder but empties its text", () => {
    const div = document.createElement("div")
    div.innerHTML =
      '<p>typed<span contenteditable="false">Ask anything</span></p><p>second</p>'
    document.body.appendChild(div)

    clearInput(div)

    expect(div.querySelectorAll("p")).toHaveLength(1)
    expect(div.textContent).toBe("Ask anything")
  })
})

describe("setTextControlValue", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("sets the value through the prototype setter and dispatches an input event", () => {
    const textarea = document.createElement("textarea")
    document.body.appendChild(textarea)
    // Shadow the instance property like React's value tracker does.
    const instanceSetter = vi.fn()
    Object.defineProperty(textarea, "value", {
      configurable: true,
      get: () => "tracked",
      set: instanceSetter,
    })
    const events: InputEvent[] = []
    textarea.addEventListener("input", (e) => events.push(e as InputEvent))

    setTextControlValue(textarea, "hello")

    expect(instanceSetter).not.toHaveBeenCalled()
    // Drop the shadowing instance property to read the value that the
    // prototype setter actually stored.
    delete (textarea as any).value
    expect(textarea.value).toBe("hello")
    expect(events).toHaveLength(1)
    expect(events[0].inputType).toBe("insertText")
    expect(events[0].data).toBe("hello")
    expect(events[0].bubbles).toBe(true)
  })

  it("reports a deletion when the value is emptied", () => {
    const input = document.createElement("input")
    input.value = "restored"
    document.body.appendChild(input)
    const events: InputEvent[] = []
    input.addEventListener("input", (e) => events.push(e as InputEvent))

    setTextControlValue(input, "")

    expect(input.value).toBe("")
    expect(events[0].inputType).toBe("deleteContentBackward")
    expect(events[0].data).toBeNull()
  })
})

describe("clearLeftoverInput", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("CLI-01: empties a textarea holding leftover text", () => {
    const textarea = document.createElement("textarea")
    textarea.value = "restored prompt"
    document.body.appendChild(textarea)

    clearLeftoverInput(textarea)

    expect(textarea.value).toBe("")
  })

  it("CLI-02: leaves an empty textarea untouched", () => {
    const textarea = document.createElement("textarea")
    document.body.appendChild(textarea)
    const onInput = vi.fn()
    textarea.addEventListener("input", onInput)

    clearLeftoverInput(textarea)

    expect(onInput).not.toHaveBeenCalled()
  })

  it("CLI-03: keeps the structure of an empty contenteditable editor", () => {
    const div = createEditableDiv()
    div.innerHTML = '<div data-contents="true"><div>\n  </div></div>'
    const onInput = vi.fn()
    div.addEventListener("input", onInput)

    clearLeftoverInput(div)

    expect(div.querySelector("[data-contents]")).not.toBeNull()
    expect(onInput).not.toHaveBeenCalled()
  })

  it("CLI-04: empties a contenteditable holding leftover text", () => {
    const div = createEditableDiv()
    div.innerHTML = "<p>restored prompt</p>"

    clearLeftoverInput(div)

    expect(div.textContent).toBe("")
  })

  it("CLI-05: ignores elements that do not hold typed text", () => {
    const div = document.createElement("div")
    div.textContent = "not editable"
    const date = document.createElement("input")
    date.type = "date"
    date.value = "2026-01-01"

    clearLeftoverInput(div)
    clearLeftoverInput(date)

    expect(div.textContent).toBe("not editable")
    expect(date.value).toBe("2026-01-01")
  })
})

describe("clearLeftoverInput (fixed-value inputs)", () => {
  it("CLI-07: keeps the value of a checkbox", () => {
    const checkbox = document.createElement("input")
    checkbox.type = "checkbox"
    checkbox.value = "on"

    clearLeftoverInput(checkbox)

    expect(checkbox.value).toBe("on")
  })
})

describe("hasEnteredText", () => {
  it("CLI-06: ignores whitespace and placeholders in a contenteditable", () => {
    const div = document.createElement("div")
    div.innerHTML = '<p> </p><span contenteditable="false">Ask anything</span>'
    expect(hasEnteredText(div)).toBe(false)
    div.querySelector("p")!.textContent = "draft"
    expect(hasEnteredText(div)).toBe(true)
  })
})

describe("setChosenValue", () => {
  it("SCV-01: replaces the value of a date input and notifies listeners", () => {
    const date = document.createElement("input")
    date.type = "date"
    date.value = "2026-01-01"
    const events: string[] = []
    date.addEventListener("input", () => events.push("input"))
    date.addEventListener("change", () => events.push("change"))

    setChosenValue(date, "2026-02-02")

    expect(date.value).toBe("2026-02-02")
    expect(events).toEqual(["input", "change"])
  })

  it("SCV-02: selects an option and fires input then change on a select", () => {
    const select = document.createElement("select")
    for (const v of ["a", "b"]) {
      const option = document.createElement("option")
      option.value = v
      select.appendChild(option)
    }
    const events: string[] = []
    select.addEventListener("input", () => events.push("input"))
    select.addEventListener("change", () => events.push("change"))

    setChosenValue(select, "b")

    expect(select.value).toBe("b")
    expect(events).toEqual(["input", "change"])
  })

  it("SCV-03: keeps the current option when no option matches the value", () => {
    const select = document.createElement("select")
    for (const v of ["a", "b"]) {
      const option = document.createElement("option")
      option.value = v
      select.appendChild(option)
    }
    select.value = "b"
    const onChange = vi.fn()
    select.addEventListener("change", onChange)

    expect(setChosenValue(select, "missing")).toBe(false)
    expect(select.value).toBe("b")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("SCV-04: keeps the current date when the value can't be parsed", () => {
    const date = document.createElement("input")
    date.type = "date"
    date.value = "2026-01-01"

    expect(setChosenValue(date, "Feb 2")).toBe(false)
    expect(date.value).toBe("2026-01-01")
  })
})
