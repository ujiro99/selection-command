import { afterEach, describe, expect, it } from "vitest"
import { PageActionDispatcher } from "../dispatcher"
import { SelectorType, PAGE_ACTION_EVENT } from "@/const"

const codeText = `    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [documentUrl],
    })`

const inputCases = [
  { tag: "textarea", text: codeText },
  {
    tag: "input",
    text: "[KeyA] [Enter] {Enter} {Control>} [] [[ {{ [ 日本語 \\",
  },
] as const

describe("PageActionDispatcher literal text input", () => {
  afterEach(() => document.body.replaceChildren())

  for (const source of ["Clipboard", "SelectedText", "literal"] as const) {
    for (const { tag, text } of inputCases) {
      it(`PDI-LITERAL-${source}-${tag}: 正常系: 括弧を含む${source}を${tag}へそのまま入力する`, async () => {
        const element = document.createElement(tag)
        element.id = "target"
        document.body.append(element)

        const result = await PageActionDispatcher.input({
          type: PAGE_ACTION_EVENT.input,
          label: "Target",
          selector: "#target",
          selectorType: SelectorType.css,
          value: source === "literal" ? text : `{{${source}}}`,
          clipboardText: source === "Clipboard" ? text : "",
          selectedText: source === "SelectedText" ? text : "",
          srcUrl: "https://example.com/",
        })

        expect(result).toEqual([true])
        expect(element.value).toBe(text)
      })
    }
  }

  it("PDI-NUMBER: 正常系: 数値の入力欄では受け付けない文字を除いて入力する", async () => {
    const element = document.createElement("input")
    element.type = "number"
    element.id = "target"
    document.body.append(element)

    const result = await PageActionDispatcher.input({
      type: PAGE_ACTION_EVENT.input,
      label: "Target",
      selector: "#target",
      selectorType: SelectorType.css,
      value: "$1,200",
      clipboardText: "",
      selectedText: "",
      srcUrl: "https://example.com/",
    })

    expect(result).toEqual([true])
    expect(element.value).toBe("1200")
  })

  const inputTo = (value: string) =>
    PageActionDispatcher.input({
      type: PAGE_ACTION_EVENT.input,
      label: "Target",
      selector: "#target",
      selectorType: SelectorType.css,
      value,
      clipboardText: "",
      selectedText: "",
      srcUrl: "https://example.com/",
    })

  it("PDI-SPLIT: 正常系: 1文字ごとに分かれた入力欄では、移動したフォーカスの先に続けて入力する", async () => {
    const boxes = Array.from({ length: 4 }, (_, i) => {
      const box = document.createElement("input")
      box.maxLength = 1
      if (i === 0) box.id = "target"
      document.body.append(box)
      return box
    })
    boxes.forEach((box, i) =>
      // Moved later, as some pages do.
      box.addEventListener("input", () =>
        setTimeout(() => boxes[i + 1]?.focus()),
      ),
    )

    await inputTo("1234")

    expect(boxes.map((box) => box.value)).toEqual(["1", "2", "3", "4"])
  })

  it("PDI-FILTER: 正常系: ページが受け付けないキーの文字は入力しない", async () => {
    const element = document.createElement("input")
    element.id = "target"
    element.addEventListener("keypress", (e) => {
      if (!/\d/.test(e.key)) e.preventDefault()
    })
    document.body.append(element)

    await inputTo("$1,200")

    expect(element.value).toBe("1200")
  })

  it("PDI-LONG: 境界値: 100文字を超えるテキストは一度に入力する", async () => {
    const element = document.createElement("input")
    element.id = "target"
    let count = 0
    element.addEventListener("input", () => count++)
    document.body.append(element)

    await inputTo("a".repeat(101))

    expect(element.value).toHaveLength(101)
    expect(count).toBe(1)
  })
})
