import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SelectorType } from "@/const"
import type { PageActionStep } from "@/types"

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
})
