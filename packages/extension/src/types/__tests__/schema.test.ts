import { describe, it, expect } from "vitest"
import {
  AiPromptOptionSchema,
  commandSchema,
  folderSchema,
  normalizeCommandTitle,
} from "../schema"
import { INSERT, toInsertTemplate } from "@/services/pageAction"
import { OPEN_MODE } from "@shared/constants/open-mode"
import { PAGE_ACTION_OPEN_MODE, SPACE_ENCODING } from "@/const"

const baseOption = {
  serviceId: "chatgpt",
  openMode: OPEN_MODE.POPUP,
}

describe("AiPromptOptionSchema", () => {
  it("SC-01: should accept a prompt with no HTML attachment placeholder", () => {
    const result = AiPromptOptionSchema.safeParse({
      ...baseOption,
      prompt: "Explain: {{SelectedText}}",
    })
    expect(result.success).toBe(true)
  })

  it("SC-02: should accept a prompt with exactly one PAGE_HTML placeholder", () => {
    const result = AiPromptOptionSchema.safeParse({
      ...baseOption,
      prompt: toInsertTemplate(INSERT.PAGE_HTML),
    })
    expect(result.success).toBe(true)
  })

  it("SC-03: should accept a prompt with exactly one SELECTION_HTML placeholder", () => {
    const result = AiPromptOptionSchema.safeParse({
      ...baseOption,
      prompt: toInsertTemplate(INSERT.SELECTION_HTML),
    })
    expect(result.success).toBe(true)
  })

  it("SC-04: should reject a prompt containing both PAGE_HTML and SELECTION_HTML placeholders", () => {
    const result = AiPromptOptionSchema.safeParse({
      ...baseOption,
      prompt: `${toInsertTemplate(INSERT.PAGE_HTML)} ${toInsertTemplate(INSERT.SELECTION_HTML)}`,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["prompt"])
    }
  })

  it("SC-05: should reject a prompt containing the same HTML placeholder twice", () => {
    const result = AiPromptOptionSchema.safeParse({
      ...baseOption,
      prompt: `${toInsertTemplate(INSERT.PAGE_HTML)} and again ${toInsertTemplate(INSERT.PAGE_HTML)}`,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["prompt"])
    }
  })
})

describe("excludeFromGlobalIconColor in schemas", () => {
  it("SC-06: accepts command with excludeFromGlobalIconColor true and false", () => {
    const validSearchCmd = {
      id: "test-cmd",
      openMode: OPEN_MODE.POPUP,
      title: "Test Search",
      iconUrl: "https://example.com/icon.png",
      searchUrl: "https://example.com/search?q=%s",
      openModeSecondary: OPEN_MODE.TAB,
      spaceEncoding: SPACE_ENCODING.PLUS,
      excludeFromGlobalIconColor: true,
    }
    const res = commandSchema.safeParse(validSearchCmd)
    expect(res.success).toBe(true)
    if (res.success && res.data.openMode === OPEN_MODE.POPUP) {
      expect(res.data.excludeFromGlobalIconColor).toBe(true)
    }

    const withoutOverride = {
      ...validSearchCmd,
      excludeFromGlobalIconColor: undefined,
    }
    const res2 = commandSchema.safeParse(withoutOverride)
    expect(res2.success).toBe(true)
  })

  it("SC-07: accepts folder with excludeFromGlobalIconColor", () => {
    const validFolder = {
      id: "test-folder",
      title: "Test Folder",
      iconUrl: "https://example.com/folder.png",
      excludeFromGlobalIconColor: true,
    }
    const res = folderSchema.safeParse(validFolder)
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data.excludeFromGlobalIconColor).toBe(true)
    }
  })
})

describe("Hub content tracking in schemas", () => {
  it("SC-18: keeps contentUpdatedAt and contentHash so edits do not drop them", () => {
    const cmd = {
      id: "test-cmd",
      openMode: OPEN_MODE.POPUP,
      title: "Test Search",
      iconUrl: "https://example.com/icon.png",
      searchUrl: "https://example.com/search?q=%s",
      openModeSecondary: OPEN_MODE.TAB,
      spaceEncoding: SPACE_ENCODING.PLUS,
      contentUpdatedAt: "2026-01-01T00:00:00.000Z",
      contentHash: "abc123",
    }
    const res = commandSchema.safeParse(cmd)
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data).toMatchObject({
        contentUpdatedAt: "2026-01-01T00:00:00.000Z",
        contentHash: "abc123",
      })
    }
  })
})

describe("PageActionOption in schemas", () => {
  const basePageActionCmd = {
    id: "test-pa-cmd",
    openMode: OPEN_MODE.PAGE_ACTION,
    title: "Test Page Action",
    iconUrl: "https://example.com/icon.png",
    pageActionOption: {
      startUrl: "https://example.com",
      openMode: "popup",
      steps: [],
    },
  }

  it("SC-08: accepts PageAction command without userVariables (backward compatibility)", () => {
    const res = commandSchema.safeParse(basePageActionCmd)
    expect(res.success).toBe(true)
  })

  it("SC-09: accepts PageAction command with an empty userVariables list", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: [],
      },
    })
    expect(res.success).toBe(true)
  })

  it("SC-10: accepts PageAction command with a configured user variable", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: [
          { name: "Prompt", value: "Summarize: {{SelectedText}}" },
        ],
      },
    })
    expect(res.success).toBe(true)
    if (res.success && res.data.openMode === OPEN_MODE.PAGE_ACTION) {
      expect(res.data.pageActionOption.userVariables?.[0].value).toBe(
        "Summarize: {{SelectedText}}",
      )
    }
  })

  it("SC-13: rejects a user variable whose name collides with a built-in", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: [{ name: "SelectedText", value: "x" }],
      },
    })
    expect(res.success).toBe(false)
  })

  it("SC-14: rejects more than five user variables", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: Array.from({ length: 6 }, (_, i) => ({
          name: `Var${i}`,
          value: "x",
        })),
      },
    })
    expect(res.success).toBe(false)
  })

  it("SC-15: rejects an empty user variable name", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: [{ name: "", value: "x" }],
      },
    })
    expect(res.success).toBe(false)
  })

  it("SC-16: rejects a user variable name longer than 20 characters", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: [{ name: "A12345678901234567890", value: "x" }],
      },
    })
    expect(res.success).toBe(false)
  })

  it("SC-17: rejects duplicate user variable names", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        userVariables: [
          { name: "Prompt", value: "first" },
          { name: "Prompt", value: "second" },
        ],
      },
    })
    expect(res.success).toBe(false)
  })

  it("SC-11: accepts PageAction command with openMode SIDE_PANEL", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
      },
    })
    expect(res.success).toBe(true)
    if (res.success && res.data.openMode === OPEN_MODE.PAGE_ACTION) {
      expect(res.data.pageActionOption.openMode).toBe(
        PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
      )
    }
  })

  it("SC-12: accepts PageAction command with openMode SIDE_PANEL and a user variable", () => {
    const res = commandSchema.safeParse({
      ...basePageActionCmd,
      pageActionOption: {
        ...basePageActionCmd.pageActionOption,
        openMode: PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
        userVariables: [
          { name: "Prompt", value: "Explain {{SelectedText}} in detail" },
        ],
      },
    })
    expect(res.success).toBe(true)
    if (res.success && res.data.openMode === OPEN_MODE.PAGE_ACTION) {
      expect(res.data.pageActionOption.openMode).toBe(
        PAGE_ACTION_OPEN_MODE.SIDE_PANEL,
      )
      expect(res.data.pageActionOption.userVariables?.[0].value).toBe(
        "Explain {{SelectedText}} in detail",
      )
    }
  })
})

describe("normalizeCommandTitle", () => {
  it("SC-19: trims and collapses whitespace runs into one ASCII space", () => {
    expect(normalizeCommandTitle("  Google  ")).toBe("Google")
    expect(normalizeCommandTitle("Google   Search")).toBe("Google Search")
    expect(normalizeCommandTitle("Google\u3000検索")).toBe("Google 検索")
    expect(normalizeCommandTitle("A\t\nB")).toBe("A B")
    expect(normalizeCommandTitle("\u3000\u3000検索\u3000")).toBe("検索")
    expect(normalizeCommandTitle("Google 検索")).toBe("Google 検索")
  })
})

describe("command title in schemas", () => {
  const searchCmd = (title: string) => ({
    id: "test-cmd",
    openMode: OPEN_MODE.POPUP,
    title,
    iconUrl: "https://example.com/icon.png",
    searchUrl: "https://example.com/search?q=%s",
    openModeSecondary: OPEN_MODE.TAB,
    spaceEncoding: SPACE_ENCODING.PLUS,
  })

  it("SC-20: accepts a two-character title", () => {
    const res = commandSchema.safeParse(searchCmd("検索"))
    expect(res.success).toBe(true)
  })

  it("SC-21: rejects a one-character title", () => {
    const res = commandSchema.safeParse(searchCmd("a"))
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues[0].path).toEqual(["title"])
    }
  })

  it("SC-25: accepts a 100-character title and rejects a 101-character one", () => {
    expect(commandSchema.safeParse(searchCmd("a".repeat(100))).success).toBe(
      true,
    )
    const res = commandSchema.safeParse(searchCmd("a".repeat(101)))
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues[0].path).toEqual(["title"])
    }
  })

  it("SC-26: checks the max length after normalization", () => {
    const res = commandSchema.safeParse(searchCmd(` ${"a".repeat(100)}  `))
    expect(res.success).toBe(true)
  })

  it("SC-22: returns the normalized title", () => {
    const res = commandSchema.safeParse(searchCmd(" Google\u3000\u3000検索 "))
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data.title).toBe("Google 検索")
    }
  })

  it("SC-23: checks the title length after normalization", () => {
    const res = commandSchema.safeParse(searchCmd(" a\u3000 "))
    expect(res.success).toBe(false)
  })

  it("SC-24: keeps the default title when it is omitted", () => {
    const res = commandSchema.safeParse({
      id: "copy-cmd",
      openMode: OPEN_MODE.COPY,
      iconUrl: "https://example.com/icon.png",
    })
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data.title).toBe("Copy text")
    }
  })
})

describe("searchUrl in schemas", () => {
  const searchCmd = (searchUrl: string) => ({
    id: "test-cmd",
    openMode: OPEN_MODE.POPUP,
    title: "Search",
    iconUrl: "https://example.com/icon.png",
    searchUrl,
    openModeSecondary: OPEN_MODE.TAB,
    spaceEncoding: SPACE_ENCODING.PLUS,
  })

  const geminiLink =
    "[https://example.com/search?q=%s](https://www.google.com/search?q=https://example.com/search?q%3D%25s)"

  it("SC-27: accepts a Gemini markdown link and unwraps it to the URL", () => {
    const res = commandSchema.safeParse(searchCmd(geminiLink))
    expect(res.success).toBe(true)
    if (res.success && "searchUrl" in res.data) {
      expect(res.data.searchUrl).toBe("https://example.com/search?q=%s")
    }
  })

  it("SC-28: accepts a Gemini markdown link for an API command", () => {
    const res = commandSchema.safeParse({
      id: "api-cmd",
      openMode: OPEN_MODE.API,
      title: "API",
      iconUrl: "https://example.com/icon.png",
      searchUrl: geminiLink,
    })
    expect(res.success).toBe(true)
  })

  it("SC-29: still rejects a value that is not a URL", () => {
    const res = commandSchema.safeParse(searchCmd("not a url"))
    expect(res.success).toBe(false)
  })
})

describe("command icon in schemas", () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>'
  const cmd = (icon: { iconUrl: string; iconSvg?: string }) => ({
    id: "test-cmd",
    openMode: OPEN_MODE.POPUP,
    title: "Test Search",
    searchUrl: "https://example.com/search?q=%s",
    openModeSecondary: OPEN_MODE.TAB,
    spaceEncoding: SPACE_ENCODING.PLUS,
    ...icon,
  })

  it("SC-30: accepts an SVG icon without an icon URL", () => {
    const res = commandSchema.safeParse(cmd({ iconUrl: "", iconSvg: SVG }))
    expect(res.success).toBe(true)
    if (res.success) expect(res.data.iconSvg).toBe(SVG)
  })

  it("SC-31: accepts a data URL icon", () => {
    const res = commandSchema.safeParse(
      cmd({ iconUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }),
    )
    expect(res.success).toBe(true)
  })

  it("SC-32: rejects a command with neither an icon URL nor an SVG", () => {
    const res = commandSchema.safeParse(cmd({ iconUrl: "", iconSvg: "" }))
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues.map((i) => i.path)).toContainEqual(["iconUrl"])
    }
  })

  it("SC-33: rejects an icon that is neither a URL nor an SVG", () => {
    expect(commandSchema.safeParse(cmd({ iconUrl: "icon.png" })).success).toBe(
      false,
    )
    expect(
      commandSchema.safeParse(cmd({ iconUrl: "", iconSvg: "<div></div>" }))
        .success,
    ).toBe(false)
  })
})
