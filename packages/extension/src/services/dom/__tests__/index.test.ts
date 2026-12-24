import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { APP_ID, POPUP_DISABLED_ATTR } from "@/const"
import { emulateContentEditable } from "@/test/contentEditable"
import {
  getSelectionText,
  getInputSelectionEndPoint,
  getEditableSelectionEndPoint,
  getPageHtml,
  isInputOrTextarea,
  isEditable,
  getEditingHost,
  isSelectionInDisabledArea,
  urlsInSelection,
  findPressedAnchorElement,
} from "../index"

describe("getSelectionText", () => {
  afterEach(() => {
    document.body.innerHTML = ""
    window.getSelection()?.removeAllRanges()
  })

  it("GST-01: returns selected text from input element", () => {
    const input = document.createElement("input")
    input.type = "text"
    input.value = "hello world"
    document.body.appendChild(input)
    input.focus()
    input.setSelectionRange(0, 5)

    const result = getSelectionText()
    expect(result).toBe("hello")
  })

  it("GST-02: returns selected text from textarea element", () => {
    const textarea = document.createElement("textarea")
    textarea.value = "foo bar baz"
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.setSelectionRange(4, 7)

    const result = getSelectionText()
    expect(result).toBe("bar")
  })

  it("GST-03: returns trimmed selected text from input", () => {
    const input = document.createElement("input")
    input.type = "text"
    input.value = "  hello  "
    document.body.appendChild(input)
    input.focus()
    input.setSelectionRange(0, 9)

    const result = getSelectionText()
    expect(result).toBe("hello")
  })

  it("GST-04: returns empty string when nothing is selected", () => {
    const result = getSelectionText()
    expect(result).toBe("")
  })

  it("GST-05: returns selected text from normal DOM selection", () => {
    const p = document.createElement("p")
    p.textContent = "hello world"
    document.body.appendChild(p)

    const range = document.createRange()
    range.setStart(p.firstChild!, 0)
    range.setEnd(p.firstChild!, 5)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    const result = getSelectionText()
    expect(result).toBe("hello")
  })

  it("GST-06: returns empty string when input has no selection range", () => {
    const input = document.createElement("input")
    input.type = "text"
    input.value = "hello"
    document.body.appendChild(input)
    input.focus()
    // No setSelectionRange called, selectionStart === selectionEnd === 0
    input.setSelectionRange(0, 0)

    const result = getSelectionText()
    expect(result).toBe("")
  })
})

describe("getInputSelectionEndPoint", () => {
  let input: HTMLInputElement
  let textarea: HTMLTextAreaElement

  beforeEach(() => {
    input = document.createElement("input")
    input.type = "text"
    input.value = "hello world"
    document.body.appendChild(input)

    textarea = document.createElement("textarea")
    textarea.value = "line1\nline2\nline3"
    document.body.appendChild(textarea)
  })

  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("GISEP-01: returns coordinates for input with selection", () => {
    input.focus()
    input.setSelectionRange(0, 5)

    const result = getInputSelectionEndPoint(input)
    // In jsdom, getBoundingClientRect returns zeros, but the function
    // should still return a Point (not null)
    expect(result).not.toBeNull()
    expect(result).toHaveProperty("x")
    expect(result).toHaveProperty("y")
  })

  it("GISEP-02: backward selection uses selectionStart as caretPos", () => {
    input.focus()
    input.setSelectionRange(2, 5, "backward")

    // The function should not throw and should return a point
    const result = getInputSelectionEndPoint(input)
    expect(result).not.toBeNull()
    expect(result).toHaveProperty("x")
    expect(result).toHaveProperty("y")
  })

  it("GISEP-03: returns null when selectionEnd is null", () => {
    // Create a mock input where selectionEnd is null
    const mockInput = document.createElement("input")
    mockInput.type = "file" // file inputs have null selectionEnd
    document.body.appendChild(mockInput)

    // File inputs throw on selectionEnd access, so we use a mock
    const fakeInput = {
      selectionEnd: null,
    } as unknown as HTMLInputElement

    const result = getInputSelectionEndPoint(fakeInput)
    expect(result).toBeNull()
  })

  it("GISEP-04: works with textarea element", () => {
    textarea.focus()
    textarea.setSelectionRange(0, 5)

    const result = getInputSelectionEndPoint(textarea)
    expect(result).not.toBeNull()
    expect(result).toHaveProperty("x")
    expect(result).toHaveProperty("y")
  })

  it("GISEP-05: cleans up mirror div after measurement", () => {
    input.focus()
    input.setSelectionRange(0, 5)

    const childCountBefore = document.body.children.length
    getInputSelectionEndPoint(input)
    const childCountAfter = document.body.children.length

    expect(childCountAfter).toBe(childCountBefore)
  })
})

describe("getEditableSelectionEndPoint", () => {
  afterEach(() => {
    document.body.innerHTML = ""
    window.getSelection()?.removeAllRanges()
  })

  it("GESEP-01: returns null when rangeCount is 0", () => {
    // Ensure no selection exists
    window.getSelection()?.removeAllRanges()

    const result = getEditableSelectionEndPoint()
    expect(result).toBeNull()
  })

  it("GESEP-02: returns null when selection is null", () => {
    // Mock getSelection to return null
    vi.spyOn(window, "getSelection").mockReturnValue(null)

    const result = getEditableSelectionEndPoint()
    expect(result).toBeNull()

    vi.mocked(window.getSelection).mockRestore()
  })

  it("GESEP-03: returns null when focusNode is null", () => {
    // Create a selection mock where focusNode is null
    const mockSelection = {
      rangeCount: 1,
      focusNode: null,
      focusOffset: 0,
      getRangeAt: vi.fn().mockReturnValue({
        cloneRange: vi.fn().mockReturnValue({
          setStart: vi.fn(),
          setEnd: vi.fn(),
          getBoundingClientRect: vi
            .fn()
            .mockReturnValue({ width: 0, height: 0, left: 0, bottom: 0 }),
        }),
      }),
    } as unknown as Selection
    vi.spyOn(window, "getSelection").mockReturnValue(mockSelection)

    const result = getEditableSelectionEndPoint()
    expect(result).toBeNull()

    vi.mocked(window.getSelection).mockRestore()
  })

  it("GESEP-04: returns coordinates when selection range has valid rect", () => {
    // Mock getSelection to return a fully controlled selection with valid rect
    const mockEndRange = {
      setStart: vi.fn(),
      setEnd: vi.fn(),
      getBoundingClientRect: vi.fn().mockReturnValue({
        width: 1,
        height: 16,
        left: 100,
        bottom: 120,
        top: 104,
        right: 101,
      }),
    }
    const mockRange = {
      cloneRange: vi.fn().mockReturnValue(mockEndRange),
    }
    const mockSel = {
      rangeCount: 1,
      focusNode: document.createTextNode("hello"),
      focusOffset: 3,
      getRangeAt: vi.fn().mockReturnValue(mockRange),
    } as unknown as Selection
    vi.spyOn(window, "getSelection").mockReturnValue(mockSel)

    const result = getEditableSelectionEndPoint()
    expect(result).toEqual({ x: 100, y: 120 })

    vi.mocked(window.getSelection).mockRestore()
  })
})

describe("getPageHtml", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("GPH-01: excludes the content script's injected container", () => {
    const marker = document.createElement("p")
    marker.textContent = "page content"
    document.body.appendChild(marker)

    const rootDom = document.createElement("div")
    rootDom.id = APP_ID
    document.body.appendChild(rootDom)

    const html = getPageHtml()
    expect(html).not.toContain(`id="${APP_ID}"`)
    expect(html).toContain("page content")
  })

  it("GPH-02: excludes the Command Hub's injected container", () => {
    const marker = document.createElement("p")
    marker.textContent = "page content"
    document.body.appendChild(marker)

    const hubDom = document.createElement("div")
    hubDom.id = `${APP_ID}-hub`
    document.body.appendChild(hubDom)

    const html = getPageHtml()
    expect(html).not.toContain(`id="${APP_ID}-hub"`)
    expect(html).toContain("page content")
  })

  it("GPH-03: excludes both injected containers when present together", () => {
    const marker = document.createElement("p")
    marker.textContent = "page content"
    document.body.appendChild(marker)

    const rootDom = document.createElement("div")
    rootDom.id = APP_ID
    document.body.appendChild(rootDom)

    const hubDom = document.createElement("div")
    hubDom.id = `${APP_ID}-hub`
    document.body.appendChild(hubDom)

    const html = getPageHtml()
    expect(html).not.toContain(`id="${APP_ID}"`)
    expect(html).not.toContain(`id="${APP_ID}-hub"`)
    expect(html).toContain("page content")
  })

  it("GPH-04: returns page HTML unchanged when no injected containers exist", () => {
    const marker = document.createElement("p")
    marker.textContent = "page content"
    document.body.appendChild(marker)

    const html = getPageHtml()
    expect(html).toContain("page content")
    expect(html).toContain("<html")
  })
})

describe("isInputOrTextarea", () => {
  it("IIOT-01: returns true for text input", () => {
    const input = document.createElement("input")
    input.type = "text"
    expect(isInputOrTextarea(input)).toBe(true)
  })

  it("IIOT-02: returns true for textarea", () => {
    const textarea = document.createElement("textarea")
    expect(isInputOrTextarea(textarea)).toBe(true)
  })

  it("IIOT-03: returns false for checkbox input", () => {
    const input = document.createElement("input")
    input.type = "checkbox"
    expect(isInputOrTextarea(input)).toBe(false)
  })

  it("IIOT-04: returns false for null", () => {
    expect(isInputOrTextarea(null)).toBe(false)
  })

  it("IIOT-05: returns false for div element", () => {
    const div = document.createElement("div")
    expect(isInputOrTextarea(div)).toBe(false)
  })

  it("IIOT-06: returns true for url input", () => {
    const input = document.createElement("input")
    input.type = "url"
    expect(isInputOrTextarea(input)).toBe(true)
  })

  it("IIOT-07: returns true for search input", () => {
    const input = document.createElement("input")
    input.type = "search"
    expect(isInputOrTextarea(input)).toBe(true)
  })
})

describe("isEditable", () => {
  it("IE-01: returns true for contenteditable element", () => {
    const div = document.createElement("div")
    div.contentEditable = "true"
    document.body.appendChild(div)
    // jsdom does not implement isContentEditable, so we mock it
    Object.defineProperty(div, "isContentEditable", { value: true })
    expect(isEditable(div)).toBe(true)
    document.body.removeChild(div)
  })

  it("IE-02: returns false for non-editable element", () => {
    const div = document.createElement("div")
    expect(isEditable(div)).toBeFalsy()
  })

  it("IE-03: returns false for non-HTMLElement", () => {
    expect(isEditable("string")).toBe(false)
    expect(isEditable(null)).toBe(false)
  })
})

describe("getEditingHost", () => {
  let restore: () => void
  beforeEach(() => {
    restore = emulateContentEditable()
    document.body.innerHTML = `
      <div id="outside"><div id="host" contenteditable="true">
        <p id="para">hello<span id="mark">world</span></p>
        <span id="chip" contenteditable="false"><b id="label">@bob</b></span>
        <div id="inner" contenteditable="true"><p id="deep"></p></div>
      </div></div>`
  })
  afterEach(() => {
    restore()
    document.body.innerHTML = ""
  })

  const byId = (id: string) => document.getElementById(id)

  it("GEH-01: returns the host for the elements inside it", () => {
    expect(getEditingHost(byId("para"))).toBe(byId("host"))
    expect(getEditingHost(byId("mark"))).toBe(byId("host"))
    expect(getEditingHost(byId("host"))).toBe(byId("host"))
  })

  it("GEH-02: returns the host for a text node inside it", () => {
    expect(getEditingHost(byId("para")!.firstChild)).toBe(byId("host"))
  })

  it("GEH-03: returns the outermost host of nested editable regions", () => {
    expect(getEditingHost(byId("deep"))).toBe(byId("host"))
  })

  it("GEH-04: returns null outside editable content", () => {
    expect(getEditingHost(byId("outside"))).toBeNull()
    expect(getEditingHost(byId("chip"))).toBeNull()
    expect(getEditingHost(byId("label"))).toBeNull()
    expect(getEditingHost(null)).toBeNull()
  })

  it("GEH-05: stops at the body in design mode", () => {
    document.documentElement.setAttribute("contenteditable", "true")
    try {
      expect(getEditingHost(byId("outside"))).toBe(document.body)
    } finally {
      document.documentElement.removeAttribute("contenteditable")
    }
  })
})

describe("urlsInSelection", () => {
  afterEach(() => {
    document.body.innerHTML = ""
    window.getSelection()?.removeAllRanges()
  })

  const selectContents = (el: Node) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    return selection?.toString() ?? ""
  }

  it("US-01: finds a URL written in the selected text", () => {
    const p = document.createElement("p")
    p.textContent = "詳細は https://example.com/a を参照"
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual(["https://example.com/a"])
  })

  it("US-02: finds the href of a selected hyperlink", () => {
    const p = document.createElement("p")
    p.innerHTML = 'Visit <a href="https://example.com/a">our site</a> now'
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual(["https://example.com/a"])
  })

  it("US-03: uses the href when the selection is inside a hyperlink", () => {
    const p = document.createElement("p")
    p.innerHTML = '<a href="https://example.com/a">click here</a>'
    document.body.appendChild(p)
    const text = selectContents(p.querySelector("a")!.firstChild!)

    expect(urlsInSelection(text)).toEqual(["https://example.com/a"])
  })

  it("US-04: ignores the text of a hyperlink whose href differs", () => {
    const p = document.createElement("p")
    p.innerHTML =
      '<a href="https://short.example/x">https://example.com/long</a>'
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual(["https://short.example/x"])
  })

  it("US-05: merges a hyperlink and the same URL in the text", () => {
    const p = document.createElement("p")
    p.innerHTML =
      '<a href="https://example.com/a">link</a> https://example.com/a'
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual(["https://example.com/a"])
  })

  it("US-06: returns all URLs from hyperlinks and the text", () => {
    const p = document.createElement("p")
    p.innerHTML = '<a href="https://example.com/a">link</a> www.example.org'
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual([
      "https://example.com/a",
      "https://www.example.org/",
    ])
  })

  it("US-07: ignores a hyperlink that is not http(s)", () => {
    const p = document.createElement("p")
    p.innerHTML = '<a href="mailto:a@example.com">mail</a>'
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual([])
  })

  it("US-12: finds the href of a selected hyperlink to a data URL", () => {
    const p = document.createElement("p")
    p.innerHTML =
      '<a href="data:text/plain;charset=utf-8,Download test">download</a>'
    document.body.appendChild(p)
    const text = selectContents(p.querySelector("a")!.firstChild!)

    expect(urlsInSelection(text)).toEqual([
      "data:text/plain;charset=utf-8,Download test",
    ])
  })

  it("US-10: searches URLs in the given text that keeps line breaks", () => {
    // Each line is a separate element, so the DOM text has no line breaks.
    const div = document.createElement("div")
    div.innerHTML =
      "<div>[a](https://example.com/a)</div><div>https://example.com/b</div>"
    document.body.appendChild(div)
    selectContents(div)

    expect(
      urlsInSelection("[a](https://example.com/a)\nhttps://example.com/b"),
    ).toEqual(["https://example.com/a", "https://example.com/b"])
  })

  it("US-11: excludes a partially selected URL in the text of a hyperlink", () => {
    const p = document.createElement("p")
    p.innerHTML =
      'go <a href="https://short.example/x">https://example.com/long</a>'
    document.body.appendChild(p)
    const link = p.querySelector("a")!.firstChild!
    const range = document.createRange()
    range.setStart(p.firstChild!, 0)
    range.setEnd(link, "https://example.com/lo".length)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)

    expect(urlsInSelection(selection?.toString() ?? "")).toEqual([
      "https://short.example/x",
    ])
  })

  it("US-13: finds a URL in the text that is also written in a hyperlink text", () => {
    const p = document.createElement("p")
    p.innerHTML =
      '<a href="https://short.example/x">https://example.com/b</a> and https://example.com/b'
    document.body.appendChild(p)
    const text = selectContents(p)

    expect(urlsInSelection(text)).toEqual([
      "https://short.example/x",
      "https://example.com/b",
    ])
  })

  it("US-08: falls back to the given text without a DOM selection", () => {
    expect(urlsInSelection("https://example.com/a")).toEqual([
      "https://example.com/a",
    ])
  })

  it("US-09: uses the given text for a selection inside a textarea", () => {
    const textarea = document.createElement("textarea")
    textarea.value = "go to https://example.com/a"
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.setSelectionRange(0, textarea.value.length)

    expect(urlsInSelection(textarea.value)).toEqual(["https://example.com/a"])
  })
})

describe("isSelectionInDisabledArea", () => {
  afterEach(() => {
    document.body.innerHTML = ""
    window.getSelection()?.removeAllRanges()
  })

  const setup = () => {
    document.body.innerHTML = `
      <p id="outside">outside text</p>
      <div ${POPUP_DISABLED_ATTR}>
        <p id="inside">inside <b id="bold">bold</b> text</p>
        <input id="input" value="input text" />
      </div>
      <input id="outsideInput" value="outside input" />
    `
  }

  const select = (
    startNode: Node,
    startOffset: number,
    endNode: Node,
    endOffset: number,
  ) => {
    const s = window.getSelection()!
    s.removeAllRanges()
    s.setBaseAndExtent(startNode, startOffset, endNode, endOffset)
  }

  it("SIDA-01: returns false when nothing is selected", () => {
    setup()
    expect(isSelectionInDisabledArea()).toBe(false)
  })

  it("SIDA-02: returns false for a selection outside the area", () => {
    setup()
    const text = document.getElementById("outside")!.firstChild!
    select(text, 0, text, 7)
    expect(isSelectionInDisabledArea()).toBe(false)
  })

  it("SIDA-03: returns true for a selection inside the area", () => {
    setup()
    const text = document.getElementById("bold")!.firstChild!
    select(text, 0, text, 4)
    expect(isSelectionInDisabledArea()).toBe(true)
  })

  it("SIDA-04: returns true when one end of the selection is inside the area", () => {
    setup()
    const outside = document.getElementById("outside")!.firstChild!
    const inside = document.getElementById("inside")!.firstChild!
    select(outside, 0, inside, 3)
    expect(isSelectionInDisabledArea()).toBe(true)
  })

  it("SIDA-05: returns true for a focused input inside the area", () => {
    setup()
    const input = document.getElementById("input") as HTMLInputElement
    input.focus()
    input.setSelectionRange(0, 5)
    expect(isSelectionInDisabledArea()).toBe(true)
  })

  it("SIDA-06: returns false for a focused input outside the area", () => {
    setup()
    const input = document.getElementById("outsideInput") as HTMLInputElement
    input.focus()
    input.setSelectionRange(0, 5)
    expect(isSelectionInDisabledArea()).toBe(false)
  })
})

describe("findPressedAnchorElement", () => {
  // The anchor that elementsFromPoint reports under the pointer.
  let anchorAtPoint: Element | undefined

  beforeEach(() => {
    anchorAtPoint = undefined
    document.elementsFromPoint = () => (anchorAtPoint ? [anchorAtPoint] : [])
    document.body.innerHTML = `
      <div id="card">
        <a id="card-link" href="https://example.com/card">card</a>
        <button id="like"><span id="like-icon">like</span></button>
        <p id="text">text</p>
      </div>
      <a id="link" href="https://example.com"><span id="link-text">link</span></a>
    `
  })

  afterEach(() => {
    document.body.innerHTML = ""
  })

  const pressOn = (id: string): MouseEvent => {
    const e = new MouseEvent("mousedown", { clientX: 10, clientY: 10 })
    Object.defineProperty(e, "target", { value: document.getElementById(id) })
    return e
  }

  it("FPA-01: returns the link pressed on its child element", () => {
    expect(findPressedAnchorElement(pressOn("link-text"))?.id).toBe("link")
  })

  it("FPA-02: returns the link under the pointer when a plain element is pressed", () => {
    anchorAtPoint = document.getElementById("card-link")!
    expect(findPressedAnchorElement(pressOn("text"))?.id).toBe("card-link")
  })

  it("FPA-03: ignores the link under the pointer when a button over it is pressed", () => {
    anchorAtPoint = document.getElementById("card-link")!
    expect(findPressedAnchorElement(pressOn("like-icon"))).toBeUndefined()
  })

  it("FPA-04: returns undefined when no link is pressed", () => {
    expect(findPressedAnchorElement(pressOn("text"))).toBeUndefined()
  })
})
