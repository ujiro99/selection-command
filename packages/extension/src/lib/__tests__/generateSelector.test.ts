import { afterEach, describe, expect, it } from "vitest"
import { generateSelector } from "../generateSelector"

const render = (html: string): Element => {
  document.body.innerHTML = html
  return document.querySelector("[data-target]") as Element
}

/** Generate a selector and check that it points only to the target. */
const generate = (html: string): string => {
  const target = render(html)
  const selector = generateSelector(target)
  expect(selector).not.toBeNull()
  expect([...document.querySelectorAll(selector!)]).toEqual([target])
  return selector!
}

describe("generateSelector", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it.each(["data-testid", "data-test-id", "data-test", "data-cy", "data-qa"])(
    "GS-01: prefers %s over the id, name and class",
    (name) => {
      expect(
        generate(
          `<button data-target ${name}="send" id="a" name="b" class="c"></button>`,
        ),
      ).toContain(`[${name}="send"]`)
    },
  )

  it("GS-02: prefers the id, then the name, over the class", () => {
    expect(
      generate(`<input data-target id="query" name="q" class="box">`),
    ).toBe("#query")
    expect(generate(`<input data-target name="q" class="box">`)).toBe(
      `[name="q"]`,
    )
  })

  it.each([
    "radix-:r1:",
    ":r3:",
    "headlessui-menu-button-3",
    "ember42",
    "item-10423",
    "5f2b8c1e-9d3a-4b7c",
  ])("GS-03: does not use the generated id %s", (id) => {
    expect(generate(`<input data-target id="${id}" name="city">`)).toBe(
      `[name="city"]`,
    )
  })

  it.each([
    "css-1x2y3z",
    "sc-bdVaJa",
    "Button_root__a1B2c",
    "is-open",
    "ql-blank",
    "active",
    "hover:bg-red",
    "w-[10px]",
  ])("GS-04: does not use the class %s", (name) => {
    expect(
      generate(`<p>a</p><p data-target class="${name}">b</p>`),
    ).not.toContain(".")
  })

  it.each(["search-box", "block__title", "submitButton", "step-1"])(
    "GS-05: uses the class %s",
    (name) => {
      expect(
        generate(`<p>a</p><p data-target class="${name}">b</p>`),
      ).toContain(`.${name}`)
    },
  )

  it("GS-06: never uses what depends on the language or the input", () => {
    expect(
      generate(`
        <div><input></div>
        <div><input><input data-target aria-label="Name" placeholder="Name" title="Name" value="Bob"></div>`),
    ).not.toMatch(/Name|Bob/)
  })

  it("GS-07: points to one of many similar elements", () => {
    generate(`
      <ul><li><a></a></li><li><a></a></li></ul>
      <ul><li><a></a></li><li><a data-target></a></li></ul>`)
  })

  it("GS-08: points to elements inside an SVG", () => {
    generate(`
      <button><svg><path></path></svg></button>
      <button><svg><path></path><path data-target></path></svg></button>`)
  })

  it.each([`it's`, `say "hi"`, `a\\b`])(
    "GS-09: escapes the value %s",
    (value) => {
      const target = render(`<p></p><p data-target></p>`)
      target.setAttribute("data-testid", value)
      const selector = generateSelector(target)
      expect(selector).not.toBeNull()
      expect(document.querySelector(selector!)).toBe(target)
    },
  )

  it("GS-10: returns null for an element outside the document", () => {
    expect(generateSelector(document.createElement("p"))).toBeNull()
  })
})
