import { afterEach, describe, expect, it, vi } from "vitest"
import { generateSelector } from "../generateSelector"

const render = (html: string): Element => {
  document.body.innerHTML = html
  return document.querySelector("[data-target]") as Element
}

/** Generate a selector and check that it points only to the target. */
const generateFor = (target: Element): string => {
  const selector = generateSelector(target)
  expect(selector).not.toBe("")
  expect([...document.querySelectorAll(selector)]).toEqual([target])
  return selector
}

const generate = (html: string): string => generateFor(render(html))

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
    "_r_1_",
    "radix-_r_b_",
    "field-k3j9xq2m8",
    "mat-input-3",
    "cdk-overlay-2",
    "react-select-2-input",
    "rc_select_1",
    "ui-id-7",
  ])("GS-03: does not use the generated id %s", (id) => {
    expect(generate(`<input data-target id="${id}" name="city">`)).toBe(
      `[name="city"]`,
    )
  })

  it.each([
    "css-1x2y3z",
    "sc-bdVaJa",
    "Button_root__a1B2c",
    "_button_1a2bc_12",
    "svelte-1x2y3z",
    "jss42",
    "makeStyles-root-12",
    "Mui-focusVisible",
    "isActive",
    "is-open",
    "ql-blank",
    "active",
    "ng-untouched",
    "ng-dirty",
    "hover:bg-red",
    "w-[10px]",
  ])("GS-04: does not use the class %s", (name) => {
    expect(
      generate(`<p>a</p><p data-target class="${name}">b</p>`),
    ).not.toContain(".")
  })

  it.each(["search-box", "block__title", "submitButton", "step-1", "island"])(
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
      expect(generateFor(target)).toContain("data-testid")
    },
  )

  it("GS-10: returns an empty string for an element outside the document", () => {
    expect(generateSelector(document.createElement("p"))).toBe("")
  })

  it("GS-11: returns an empty string for an element in a shadow tree", () => {
    const root = render(`<div data-target></div>`).attachShadow({
      mode: "open",
    })
    root.innerHTML = `<p id="inner"></p>`
    expect(generateSelector(root.querySelector("p")!)).toBe("")
  })

  it.each(["data-testid", "id", "name"])(
    "GS-12: does not use the %s with a comma, which splits selectors",
    (name) => {
      expect(
        generate(`<p>a</p><p data-target ${name}="a,b">b</p>`),
      ).not.toContain(",")
    },
  )

  it("GS-13: does not try too many combinations of classes", () => {
    const names = Array.from({ length: 40 }, (_, i) => `util-${i}`).join(" ")
    const target = render(
      `<p class="${names}">a</p><p data-target class="${names}">b</p>`,
    )
    const query = vi.spyOn(Element.prototype, "querySelectorAll")
    try {
      generateSelector(target)
      expect(query.mock.calls.length).toBeLessThan(1000)
    } finally {
      query.mockRestore()
    }
  })

  it("GS-14: returns an empty string for the root element and the document", () => {
    expect(generateSelector(document.documentElement)).toBe("")
    expect(generateSelector(document as unknown as Element)).toBe("")
  })
})
