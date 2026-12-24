import { describe, it, expect, afterEach, vi } from "vitest"
import { SelectorType } from "@/const"
import { queryElement, queryElements, __test } from "../queryElement"

const { splitSelectorList } = __test

describe("queryElement", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  describe("css selector", () => {
    it("QE-01: returns the element matching a single CSS selector", () => {
      document.body.innerHTML = `<button id="a">A</button>`
      const el = queryElement("#a", SelectorType.css)
      expect(el?.id).toBe("a")
    })

    it("QE-02: returns null when no element matches", () => {
      document.body.innerHTML = `<button id="a">A</button>`
      const el = queryElement("#not-found", SelectorType.css)
      expect(el).toBeNull()
    })

    it("QE-03: tries comma-separated selectors in order and returns the first match found", () => {
      document.body.innerHTML = `<button id="second">Second</button>`
      const el = queryElement("#first, #second", SelectorType.css)
      expect(el?.id).toBe("second")
    })

    it("QE-04: prefers the earlier selector in the list even when a later one matches an earlier DOM element", () => {
      // Native `document.querySelector("#first, #second")` would return
      // "second" here (first match in document order). queryElement instead
      // checks each selector segment in list order, so "first" wins even
      // though it appears later in the DOM. This deliberate deviation is
      // the behavior this test pins down.
      document.body.innerHTML = `<button id="second">Second</button><button id="first">First</button>`
      const nativeMatch = document.querySelector("#first, #second")
      expect(nativeMatch?.id).toBe("second")

      const el = queryElement("#first, #second", SelectorType.css)
      expect(el?.id).toBe("first")
    })

    it("QE-05: trims whitespace around comma-separated selectors", () => {
      document.body.innerHTML = `<button id="a">A</button>`
      const el = queryElement("  #missing ,   #a  ", SelectorType.css)
      expect(el?.id).toBe("a")
    })

    it("QE-09: returns null instead of throwing for an invalid CSS selector", () => {
      document.body.innerHTML = `<button id="a">A</button>`
      // An id containing unescaped colons (e.g. a React useId value copied
      // from DevTools) is not a valid CSS selector, and the native
      // querySelector throws a SyntaxError for it.
      const selector = "div#drag-handle:rt6: > button"
      expect(() => queryElement(selector, SelectorType.css)).not.toThrow()
      expect(queryElement(selector, SelectorType.css)).toBeNull()
    })

    it("QE-10: skips an invalid selector in the list and matches a later valid one", () => {
      document.body.innerHTML = `<button id="a">A</button>`
      const el = queryElement("div#x:y: > button, #a", SelectorType.css)
      expect(el?.id).toBe("a")
    })

    it("QE-12: does not split a comma inside a functional pseudo-class", () => {
      document.body.innerHTML = `<button id="a" class="y">A</button>`
      const el = queryElement("button:is(.x, .y)", SelectorType.css)
      expect(el?.id).toBe("a")
    })

    it("QE-13: does not split a comma inside a quoted attribute value", () => {
      document.body.innerHTML = `<div id="a" data-x="a,b"></div>`
      const el = queryElement('#missing, [data-x="a,b"]', SelectorType.css)
      expect(el?.id).toBe("a")
    })

    it("QE-11: warns only once per distinct invalid selector", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
      try {
        const selector = "div#other:zz: > span"
        queryElement(selector, SelectorType.css)
        queryElement(selector, SelectorType.css)
        const warnings = warn.mock.calls.filter((args) =>
          String(args[0]).includes(selector),
        )
        expect(warnings).toHaveLength(1)
      } finally {
        warn.mockRestore()
      }
    })
  })

  describe("xpath selector", () => {
    it("QE-06: returns the element matching a valid XPath", () => {
      document.body.innerHTML = `<button id="a">Click</button>`
      const el = queryElement("//button[@id='a']", SelectorType.xpath)
      expect(el?.id).toBe("a")
    })

    it("QE-07: returns null when the XPath is valid but matches nothing", () => {
      document.body.innerHTML = `<button id="a">Click</button>`
      const el = queryElement("//button[@id='missing']", SelectorType.xpath)
      expect(el).toBeNull()
    })

    it("QE-08: throws for an invalid XPath instead of silently returning null", () => {
      expect(() => queryElement("///[invalid(", SelectorType.xpath)).toThrow(
        /Invalid XPath/,
      )
    })
  })
})

describe("queryElements", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("QES-01: returns every match without duplicates, in selector-list order then document order", () => {
    document.body.innerHTML = `<button id="b1" class="b"></button><button id="a1" class="a b"></button><button id="a2" class="a"></button>`
    const ids = queryElements(".a, .b", SelectorType.css).map((e) => e.id)
    expect(ids).toEqual(["a1", "a2", "b1"])
  })

  it("QES-02: returns an empty array when no element matches", () => {
    expect(queryElements("#missing", SelectorType.css)).toEqual([])
  })

  it("QES-03: returns only the first match for an XPath", () => {
    document.body.innerHTML = `<button id="x"></button>`
    const els = queryElements("//button[@id='x']", SelectorType.xpath)
    expect(els.map((e) => e.id)).toEqual(["x"])
  })

  it("QES-05: keeps a selector with commas inside :is() as one entry of the list", () => {
    document.body.innerHTML = `<button id="b1" class="b"></button><button id="a1" class="a"></button><button id="c1" class="c"></button>`
    const ids = queryElements(":is(.a, .c), .b", SelectorType.css).map(
      (e) => e.id,
    )
    expect(ids).toEqual(["a1", "c1", "b1"])
  })

  it("QES-04: skips an invalid CSS selector instead of throwing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    try {
      document.body.innerHTML = `<button id="a"></button>`
      expect(queryElements("div#q:r: > button", SelectorType.css)).toEqual([])
      const els = queryElements("div#q:r: > button, #a", SelectorType.css)
      expect(els.map((e) => e.id)).toEqual(["a"])
    } finally {
      warn.mockRestore()
    }
  })
})

describe("splitSelectorList", () => {
  it("SSL-01: splits a selector list at top-level commas and trims each entry", () => {
    expect(splitSelectorList("  #a ,.b,  div > p ")).toEqual([
      "#a",
      ".b",
      "div > p",
    ])
  })

  it("SSL-02: keeps commas inside parentheses, including nested ones", () => {
    expect(
      splitSelectorList(
        "button:is(.a, .b), div:has(> p:not(.x, .y)), :where(a, b)",
      ),
    ).toEqual(["button:is(.a, .b)", "div:has(> p:not(.x, .y))", ":where(a, b)"])
  })

  it("SSL-03: keeps commas inside quoted attribute values", () => {
    expect(
      splitSelectorList(`[data-x="a,b"], [aria-label='c, d'], #e`),
    ).toEqual([`[data-x="a,b"]`, `[aria-label='c, d']`, "#e"])
  })

  it("SSL-04: keeps a bracket or quote inside a quoted value from affecting the split", () => {
    expect(splitSelectorList(`[title="(a"], [title='b]'], #c`)).toEqual([
      `[title="(a"]`,
      `[title='b]']`,
      "#c",
    ])
  })

  it("SSL-05: keeps a backslash-escaped comma", () => {
    expect(splitSelectorList("#a\\,b, #c")).toEqual(["#a\\,b", "#c"])
  })

  it("SSL-06: drops empty entries", () => {
    expect(splitSelectorList(" , #a,, ")).toEqual(["#a"])
    expect(splitSelectorList("")).toEqual([])
  })

  it("SSL-07: leaves an unclosed parenthesis in a single entry instead of throwing", () => {
    expect(splitSelectorList("#a, :is(.b, .c")).toEqual(["#a", ":is(.b, .c"])
  })
})
