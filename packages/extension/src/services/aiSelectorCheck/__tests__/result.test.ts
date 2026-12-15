import { describe, it, expect } from "vitest"
import { PAGE_STATE } from "../pageState"
import {
  decideVerdict,
  isGroupPassed,
  toMarkdown,
  SELECTOR_KIND,
  VERDICT,
  type SelectorGroupResult,
  type ServiceCheckResult,
} from "../result"

const group = (
  kind: SelectorGroupResult["kind"],
  found: boolean[],
): SelectorGroupResult => ({
  kind,
  matches: found.map((f, i) => ({ selector: `#s${i}`, found: f })),
})

describe("isGroupPassed", () => {
  it("passes when any selector matches", () => {
    expect(isGroupPassed(group(SELECTOR_KIND.INPUT, [false, true]))).toBe(true)
  })

  it("fails when no selector matches", () => {
    expect(isGroupPassed(group(SELECTOR_KIND.INPUT, [false, false]))).toBe(
      false,
    )
  })

  it("fails when any selector is invalid even if another matches", () => {
    expect(
      isGroupPassed({
        kind: SELECTOR_KIND.SUBMIT_AFTER_INPUT,
        matches: [
          { selector: "a:has(", found: false, invalid: true },
          { selector: "#ok", found: true },
        ],
      }),
    ).toBe(false)
  })

  it("passes a skipped group regardless of its matches", () => {
    expect(
      isGroupPassed({
        kind: SELECTOR_KIND.SUBMIT_INITIAL,
        matches: [],
        skipped: true,
      }),
    ).toBe(true)
  })

  it("passes an empty group (service without selectors)", () => {
    expect(isGroupPassed(group(SELECTOR_KIND.SUBMIT_AFTER_INPUT, []))).toBe(
      true,
    )
  })
})

describe("decideVerdict", () => {
  it("returns blocked when the page is not ok", () => {
    expect(decideVerdict(PAGE_STATE.LOGIN_REQUIRED, [])).toBe(VERDICT.BLOCKED)
  })

  it("returns pass when every group passes", () => {
    expect(
      decideVerdict(PAGE_STATE.OK, [
        group(SELECTOR_KIND.INPUT, [true]),
        group(SELECTOR_KIND.SUBMIT_AFTER_INPUT, [false, true]),
      ]),
    ).toBe(VERDICT.PASS)
  })

  it("returns fail when any group fails", () => {
    expect(
      decideVerdict(PAGE_STATE.OK, [
        group(SELECTOR_KIND.INPUT, [true]),
        group(SELECTOR_KIND.SUBMIT_AFTER_INPUT, [false]),
      ]),
    ).toBe(VERDICT.FAIL)
  })

  it("returns fail when autoSubmitWhen does not match", () => {
    expect(
      decideVerdict(PAGE_STATE.OK, [
        group(SELECTOR_KIND.INPUT, [true]),
        group(SELECTOR_KIND.AUTO_SUBMIT_WHEN, [false]),
      ]),
    ).toBe(VERDICT.FAIL)
  })

  it("returns fail when uploadingSelectors do not match", () => {
    expect(
      decideVerdict(PAGE_STATE.OK, [
        group(SELECTOR_KIND.INPUT, [true]),
        group(SELECTOR_KIND.UPLOADING, [false, false]),
      ]),
    ).toBe(VERDICT.FAIL)
  })

  it("passes when the uploading group is skipped (attach not possible)", () => {
    expect(
      decideVerdict(PAGE_STATE.OK, [
        group(SELECTOR_KIND.INPUT, [true]),
        { kind: SELECTOR_KIND.UPLOADING, matches: [], skipped: true },
      ]),
    ).toBe(VERDICT.PASS)
  })
})

describe("toMarkdown", () => {
  const results: ServiceCheckResult[] = [
    {
      id: "gemini",
      name: "Gemini",
      url: "https://gemini.google.com/app",
      groups: [group(SELECTOR_KIND.INPUT, [true])],
      verdict: VERDICT.PASS,
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      url: "https://chatgpt.com",
      groups: [
        group(SELECTOR_KIND.INPUT, [false]),
        group(SELECTOR_KIND.SUBMIT_AFTER_INPUT, [true]),
      ],
      verdict: VERDICT.FAIL,
    },
    {
      id: "perplexity",
      name: "Perplexity",
      url: "https://www.perplexity.ai",
      pageState: PAGE_STATE.BLOCKED,
      groups: [],
      verdict: VERDICT.BLOCKED,
    },
  ]

  it("renders one table row per service", () => {
    const md = toMarkdown(results)
    expect(md).toContain("| Gemini (`gemini`) | ✅ pass |")
    expect(md).toContain("`inputSelectors` not found")
    expect(md).toContain("page state: `blocked`")
  })

  it("marks skipped groups in the selector details", () => {
    const md = toMarkdown([
      {
        id: "chatgpt",
        name: "ChatGPT",
        url: "https://chatgpt.com",
        groups: [
          group(SELECTOR_KIND.INPUT, [false]),
          {
            kind: SELECTOR_KIND.SUBMIT_AFTER_INPUT,
            matches: [],
            skipped: true,
          },
        ],
        verdict: VERDICT.FAIL,
      },
    ])
    expect(md).toContain("- `submitSelectors (after input)` (skipped)")
  })

  it("reports uploadingSelectors that did not match", () => {
    const md = toMarkdown([
      {
        id: "gemini",
        name: "Gemini",
        url: "https://gemini.google.com/app",
        groups: [
          group(SELECTOR_KIND.INPUT, [true]),
          group(SELECTOR_KIND.UPLOADING, [false]),
        ],
        verdict: VERDICT.FAIL,
      },
    ])
    expect(md).toContain("`uploadingSelectors` not found")
  })

  it("reports autoSubmitWhen that did not match", () => {
    const md = toMarkdown([
      {
        id: "chatgpt",
        name: "ChatGPT",
        url: "https://chatgpt.com",
        groups: [
          group(SELECTOR_KIND.INPUT, [true]),
          group(SELECTOR_KIND.AUTO_SUBMIT_WHEN, [false]),
        ],
        verdict: VERDICT.FAIL,
      },
    ])
    expect(md).toContain("`autoSubmitWhen` not found")
  })

  it("escapes backslashes and pipes in an error so the row stays intact", () => {
    const md = toMarkdown([
      {
        id: "claude",
        name: "Claude",
        url: "https://claude.ai",
        groups: [],
        verdict: VERDICT.ERROR,
        error: "bad path C:\\a|b\\|c\nsecond line",
      },
    ])
    expect(md).toContain(
      "| Claude (`claude`) | 💥 error | bad path C:\\\\a\\|b\\\\\\|c |",
    )
    expect(md).not.toContain("second line")
  })

  it("keeps the row of a blocked service intact", () => {
    const md = toMarkdown([
      {
        id: "claude",
        name: "Claude",
        url: "https://claude.ai",
        finalUrl: "https://claude.ai/a|b",
        pageState: PAGE_STATE.BLOCKED,
        classification: {
          state: PAGE_STATE.BLOCKED,
          reason: "first\r\nsecond | third",
        },
        groups: [],
        verdict: VERDICT.BLOCKED,
      },
    ])
    expect(md).toContain(
      "| Claude (`claude`) | ⚠️ blocked | page state: `blocked` (https://claude.ai/a\\|b) — first second \\| third |",
    )
  })

  it("drops the rest of an error after a CRLF line break", () => {
    const md = toMarkdown([
      {
        id: "claude",
        name: "Claude",
        url: "https://claude.ai",
        groups: [],
        verdict: VERDICT.ERROR,
        error: "first line\r\nsecond line",
      },
    ])
    expect(md).toContain("| Claude (`claude`) | 💥 error | first line |")
  })

  it("lists selector details only for failed services", () => {
    const md = toMarkdown(results)
    expect(md).toContain("#### ChatGPT")
    expect(md).not.toContain("#### Gemini")
    expect(md).toContain("  - ❌ `#s0`")
  })
})
