import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SelectorType } from "@/const"
import type { PageActionStep } from "@/types"
import { emulateContentEditable } from "@/test/contentEditable"

const { send } = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock("@/services/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/ipc")>()),
  Ipc: { send },
}))

import { PageActionListener } from "@/services/pageAction"

const savedInput = (selector: string, selectorType = SelectorType.xpath) =>
  ({
    id: selector,
    delayMs: 0,
    skipRenderWait: false,
    param: {
      type: "input",
      label: "",
      value: "hello",
      selector,
      selectorType,
    },
  }) as PageActionStep

const input = (id: string, value: string) => {
  const element = document.getElementById(id) as HTMLInputElement
  element.value = value
  element.dispatchEvent(new Event("input", { bubbles: true }))
}

const sentStep = () => send.mock.calls.at(-1)?.[1]

describe("PageActionListener", () => {
  beforeEach(() => {
    send.mockClear()
    document.body.innerHTML = `<input id="first"><input id="second">`
    PageActionListener.start()
  })

  afterEach(() => {
    PageActionListener.stop()
    PageActionListener.setSteps([])
    document.body.innerHTML = ""
  })

  it("PAL-01: sends the recorded XPaths that point to the same element", () => {
    PageActionListener.setSteps([
      savedInput("//input[1]"),
      savedInput("//*[@id='first']"),
      savedInput("//input[2]"),
    ])
    input("first", "hello world")
    expect(sentStep()).toMatchObject({
      param: { selector: "#first", selectorType: SelectorType.css },
      sameXPaths: ["//input[1]", "//*[@id='first']"],
    })
  })

  it("PAL-02: sends no XPaths for another element", () => {
    PageActionListener.setSteps([savedInput("//input[1]")])
    input("second", "x")
    expect(sentStep().param.selector).toBe("#second")
    expect(sentStep()).not.toHaveProperty("sameXPaths")
  })

  it("PAL-03: keeps recording when a recorded XPath is invalid", () => {
    PageActionListener.setSteps([
      savedInput("//input["),
      savedInput("//input[1]"),
    ])
    input("first", "x")
    expect(sentStep().sameXPaths).toEqual(["//input[1]"])
  })

  it("PAL-04: does not send recorded CSS selectors", () => {
    PageActionListener.setSteps([savedInput("#first", SelectorType.css)])
    input("first", "x")
    expect(sentStep()).not.toHaveProperty("sameXPaths")
  })

  it("PAL-05: does not record an input without a selector", () => {
    const root = document.createElement("div")
    document.documentElement.append(root)
    root.innerHTML = `<input id="outside">`
    input("outside", "x")
    root.remove()
    expect(send).not.toHaveBeenCalled()
  })
  describe("in an editor", () => {
    let restore: () => void
    beforeEach(() => {
      restore = emulateContentEditable()
      // ChatGPT's composer in the tablet layout, with no id
      document.body.innerHTML = `
        <div contenteditable="true" role="textbox" class="ProseMirror">
          <p class="placeholder"><br></p>
        </div>`
    })
    afterEach(() => restore())

    const editor = () => document.querySelector(".ProseMirror")!
    const paragraph = () => editor().querySelector("p")!
    const click = (target: Element) =>
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, button: 0, detail: 1 }),
      )

    it("PAL-06: records an input from a paragraph on the editor", () => {
      // As the InputPopup inserts a variable at the caret
      paragraph().textContent = "hello"
      paragraph().dispatchEvent(new InputEvent("input", { bubbles: true }))
      expect(sentStep().param).toMatchObject({
        type: "input",
        selector: `[role="textbox"]`,
        value: "hello",
      })
    })

    it("PAL-07: records an input from a text node with the whole text", () => {
      editor().innerHTML = `<p>first</p><p>second</p>`
      const text = editor().querySelector("p:last-child")!.firstChild as Text
      text.data = "second line"
      text.dispatchEvent(new InputEvent("input", { bubbles: true }))
      expect(sentStep().param).toMatchObject({
        selector: `[role="textbox"]`,
        value: "first\nsecond line",
      })
    })

    it("PAL-08: records a click on a paragraph on the editor", () => {
      click(paragraph())
      expect(sentStep().param).toMatchObject({
        type: "click",
        selector: `[role="textbox"]`,
      })
    })

    it("PAL-09: records a click on a part that is not editable as is", () => {
      editor().insertAdjacentHTML(
        "beforeend",
        `<button contenteditable="false" class="chip">@bob</button>`,
      )
      const chip = editor().querySelector(".chip")!
      click(chip)
      expect(document.querySelector(sentStep().param.selector)).toBe(chip)
    })

    it("PAL-10: records one click for a drag across paragraphs", () => {
      editor().innerHTML = `<p>first</p><p>second</p>`
      // The click goes to the element that holds both paragraphs
      paragraph().dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0, detail: 1 }),
      )
      click(editor())
      expect(send).toHaveBeenCalledTimes(1)
      expect(sentStep().param.selector).toBe(`[role="textbox"]`)
    })

    it.each([
      ["input", `<input name="title">`],
      ["textarea", `<textarea name="title"></textarea>`],
      [
        "select",
        `<select name="title"><option>a</option><option>b</option></select>`,
      ],
    ])("PAL-11: records an input on a %s in an editor as is", (_, html) => {
      // A form in an editable page, as in design mode or a page builder
      editor().insertAdjacentHTML("beforeend", html)
      const field = editor().querySelector<HTMLInputElement>("[name=title]")!
      field.value = field instanceof HTMLSelectElement ? "b" : "foo"
      field.dispatchEvent(new Event("input", { bubbles: true }))
      expect(sentStep().param).toMatchObject({
        selector: `[name="title"]`,
        value: field.value,
      })
    })
  })
})
