import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { pastedEvent, pastedFile } from "@/test/pasteEvent"
import { SelectorType } from "@/const"
import { INSERT, InsertSymbol, toInsertTemplate } from "@/services/pageAction"

vi.mock("@/const", async () => {
  const actual = await vi.importActual("@/const")
  return {
    ...actual,
    PAGE_ACTION_TIMEOUT: 1000, // Reduce timeout for faster tests
  }
})

vi.mock("@/services/i18n", () => ({
  t: (key: string) => key,
  getUILanguage: () => "en",
}))

vi.mock("@/services/pageAction/listener", () => ({
  getKeyLabel: vi.fn(),
}))

import {
  LocaleKey,
  convReadableKeysToSymbols,
  convSymbolsToReadableKeys,
  resolveActionVariables,
  templateReferencesInsert,
  withClearBeforeFirstInput,
  withClearBeforeIfPossible,
  runFilePaste,
  PASTE_FALLBACK_MS,
} from "../helper"

describe("pageAction helper conversion", () => {
  it("returns empty string for undefined or null inputs", () => {
    expect(convSymbolsToReadableKeys(undefined)).toBe("")
    expect(convSymbolsToReadableKeys(null)).toBe("")
    expect(convReadableKeysToSymbols(undefined)).toBe("")
    expect(convReadableKeysToSymbols(null)).toBe("")
  })

  it("converts symbols to readable keys", () => {
    const value = `A {{${InsertSymbol[INSERT.SELECTED_TEXT]}}} B {{${InsertSymbol[INSERT.URL]}}}`
    expect(convSymbolsToReadableKeys(value)).toBe(
      `A {{${LocaleKey}${INSERT.SELECTED_TEXT}}} B {{${LocaleKey}${INSERT.URL}}}`,
    )
  })

  it("converts readable keys to symbols", () => {
    const value = `A {{${LocaleKey}${INSERT.CLIPBOARD}}} B {{${LocaleKey}${INSERT.LANG}}}`
    expect(convReadableKeysToSymbols(value)).toBe(
      `A {{${InsertSymbol[INSERT.CLIPBOARD]}}} B {{${InsertSymbol[INSERT.LANG]}}}`,
    )
  })

  it("leaves a user variable placeholder untouched in both directions", () => {
    expect(convSymbolsToReadableKeys("A {{MyVar}}")).toBe("A {{MyVar}}")
    expect(convReadableKeysToSymbols("A {{MyVar}}")).toBe("A {{MyVar}}")
  })

  it("only converts whole placeholder names, not substrings", () => {
    // A user variable whose name merely contains a built-in symbol must survive
    // a round trip; substring replacement used to mangle these.
    for (const name of [
      "Language",
      "MyUrl",
      "ClipboardNote",
      "SelectedTextA",
    ]) {
      const value = `A {{${name}}} B`
      expect(convSymbolsToReadableKeys(value)).toBe(value)
      expect(convReadableKeysToSymbols(value)).toBe(value)
    }
  })

  it("leaves symbols outside of a placeholder untouched", () => {
    const prose = `Open the ${InsertSymbol[INSERT.URL]} then paste`
    expect(convSymbolsToReadableKeys(prose)).toBe(prose)
  })
})

describe("resolveActionVariables", () => {
  it("HL-01: resolves built-in variables in an input value", () => {
    const result = resolveActionVariables({
      value: "Selected: {{SelectedText}}, URL: {{Url}}, Lang: {{Lang}}",
      selectedText: "Hello",
      srcUrl: "https://example.com",
    })
    expect(result).toBe("Selected: Hello, URL: https://example.com, Lang: en")
  })

  it("HL-02: resolves a user variable referenced by the value", () => {
    const result = resolveActionVariables({
      value: "{{Prompt}}",
      userVariables: [{ name: "Prompt", value: "Summarize the text" }],
    })
    expect(result).toBe("Summarize the text")
  })

  it("HL-03: resolves built-ins inside a user variable before substituting it", () => {
    const result = resolveActionVariables({
      value: "Prompt: {{Prompt}}\nOrigin: {{Url}}",
      selectedText: "Important article",
      clipboardText: "Extra context",
      srcUrl: "https://news.example.com",
      userVariables: [
        {
          name: "Prompt",
          value: "Summarize: {{SelectedText}} from {{Clipboard}}",
        },
      ],
    })
    expect(result).toBe(
      "Prompt: Summarize: Important article from Extra context\nOrigin: https://news.example.com",
    )
  })

  it("HL-04: lets a later variable reference an earlier one", () => {
    const result = resolveActionVariables({
      value: "{{Full}}",
      selectedText: "Target",
      userVariables: [
        { name: "Topic", value: "about {{SelectedText}}" },
        { name: "Full", value: "Write {{Topic}} now" },
      ],
    })
    expect(result).toBe("Write about Target now")
  })

  it("HL-05: leaves a forward reference as a literal placeholder", () => {
    const result = resolveActionVariables({
      value: "{{First}} / {{Second}}",
      userVariables: [
        { name: "First", value: "uses {{Second}}" },
        { name: "Second", value: "resolved" },
      ],
    })
    expect(result).toBe("uses {{Second}} / resolved")
  })

  it("HL-06: leaves a self reference as a literal placeholder", () => {
    const result = resolveActionVariables({
      value: "{{Loop}}",
      userVariables: [{ name: "Loop", value: "a {{Loop}} b" }],
    })
    expect(result).toBe("a {{Loop}} b")
  })

  it("HL-07: does not re-evaluate placeholders coming from substituted text", () => {
    const result = resolveActionVariables({
      value: "{{Prompt}}",
      selectedText: "The literal text {{Prompt}} must remain unchanged.",
      userVariables: [
        { name: "Prompt", value: "Explain this text:\n\n{{SelectedText}}" },
      ],
    })
    expect(result).toBe(
      "Explain this text:\n\nThe literal text {{Prompt}} must remain unchanged.",
    )
  })

  it("HL-08: does not re-evaluate placeholder-like clipboard content", () => {
    const result = resolveActionVariables({
      value: "{{Prompt}}",
      clipboardText: "{{SelectedText}} and {{Prompt}}",
      userVariables: [{ name: "Prompt", value: "Data: {{Clipboard}}" }],
    })
    expect(result).toBe("Data: {{SelectedText}} and {{Prompt}}")
  })

  it("HL-09: a user variable shadows a built-in of the same name", () => {
    const result = resolveActionVariables({
      value: "{{Lang}}",
      userVariables: [{ name: "Lang", value: "overridden" }],
    })
    expect(result).toBe("overridden")
  })

  it("HL-10: preserves unresolved unknown placeholders", () => {
    const result = resolveActionVariables({
      value: "{{UnknownVariable}} and {{Prompt}}",
      userVariables: [{ name: "Prompt", value: "Ready" }],
    })
    expect(result).toBe("{{UnknownVariable}} and Ready")
  })

  it("HL-11: resolves to the value unchanged when no user variables are given", () => {
    expect(resolveActionVariables({ value: "plain text" })).toBe("plain text")
    expect(resolveActionVariables({ value: "plain", userVariables: [] })).toBe(
      "plain",
    )
  })
})

describe("templateReferencesInsert", () => {
  it("TR-01: detects a placeholder used directly in the value", () => {
    expect(
      templateReferencesInsert("a {{Clipboard}} b", INSERT.CLIPBOARD),
    ).toBe(true)
  })

  it("TR-02: returns false when the placeholder is absent", () => {
    expect(templateReferencesInsert("a {{Url}} b", INSERT.CLIPBOARD)).toBe(
      false,
    )
  })

  it("TR-03: follows a reference through a user variable", () => {
    expect(
      templateReferencesInsert("use {{Prompt}}", INSERT.CLIPBOARD, [
        { name: "Prompt", value: "data: {{Clipboard}}" },
      ]),
    ).toBe(true)
  })

  it("TR-04: follows a chain of user variables", () => {
    expect(
      templateReferencesInsert("{{Outer}}", INSERT.CLIPBOARD, [
        { name: "Inner", value: "{{Clipboard}}" },
        { name: "Outer", value: "wraps {{Inner}}" },
      ]),
    ).toBe(true)
  })

  it("TR-05: ignores a variable the value never references", () => {
    expect(
      templateReferencesInsert("{{Other}}", INSERT.CLIPBOARD, [
        { name: "Unused", value: "{{Clipboard}}" },
        { name: "Other", value: "plain" },
      ]),
    ).toBe(false)
  })

  it("TR-06: terminates on cyclic variable data", () => {
    expect(
      templateReferencesInsert("{{A}}", INSERT.CLIPBOARD, [
        { name: "A", value: "{{B}}" },
        { name: "B", value: "{{A}}" },
      ]),
    ).toBe(false)
  })

  it("TR-07: does not follow a forward reference", () => {
    expect(
      templateReferencesInsert("{{A}}", INSERT.CLIPBOARD, [
        { name: "A", value: "uses {{C}}" },
        { name: "C", value: "{{Clipboard}}" },
      ]),
    ).toBe(false)
  })
})

describe("withClearBeforeFirstInput", () => {
  const step = (id: string, param: Record<string, unknown>) =>
    ({ id, delayMs: 0, skipRenderWait: false, param }) as any

  it("CF-01: enables the clear on the first input step only", () => {
    const steps = [
      step("s", { type: "start", label: "Start" }),
      step("i1", { type: "input", label: "a", selector: "#a", value: "x" }),
      step("c", { type: "click", label: "b", selector: "#b" }),
      step("i2", { type: "input", label: "a", selector: "#a", value: "y" }),
    ]

    const original = structuredClone(steps)
    const result = withClearBeforeFirstInput(steps)

    expect(result).toEqual([
      original[0],
      {
        ...original[1],
        param: { ...original[1].param, clearBeforeIfPossible: true },
      },
      original[2],
      original[3],
    ])
    expect(steps).toEqual(original)
  })

  it("CF-02: returns the steps unchanged when there is no input step", () => {
    const steps = [step("c", { type: "click", label: "b", selector: "#b" })]
    expect(withClearBeforeFirstInput(steps)).toBe(steps)
  })
})

describe("withClearBeforeIfPossible", () => {
  it("CF-03: enables the clear on an input step without changing the original", () => {
    const step = {
      id: "i",
      delayMs: 0,
      skipRenderWait: false,
      param: { type: "input", label: "a", selector: "#a", value: "x" },
    } as any

    const result = withClearBeforeIfPossible(step)

    expect(result.param).toEqual({ ...step.param, clearBeforeIfPossible: true })
    expect(step.param.clearBeforeIfPossible).toBeUndefined()
  })

  it("CF-04: leaves a non-input step as-is", () => {
    const step = { id: "c", param: { type: "click" } } as any
    expect(withClearBeforeIfPossible(step)).toBe(step)
  })
})

// jsdom's File/Blob don't implement `.text()`, so read via FileReader instead.
function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsText(file)
  })
}

describe("runFilePaste", () => {
  const pageHtml = toInsertTemplate(INSERT.PAGE_HTML)
  const selectionHtml = toInsertTemplate(INSERT.SELECTION_HTML)
  const baseParam = {
    selector: ".chat-input",
    selectorType: SelectorType.css,
    label: "Paste page HTML",
    fileName: "my-page.html",
    fileType: "text/html",
  }

  // An editor takes the paste by cancelling the event: dispatchEvent then
  // returns false.
  const setup = (accepts: () => boolean = () => true) => {
    const element = document.createElement("div")
    element.className = "chat-input"
    element.focus = vi.fn()
    element.dispatchEvent = vi.fn(() => !accepts())
    document.body.appendChild(element)
    return element
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ""
  })

  it("PFI-01: expands the HTML placeholders and pastes the result as a File", async () => {
    const element = setup()

    const result = await runFilePaste({
      ...baseParam,
      value: `prefix ${pageHtml} ${selectionHtml} suffix`,
      pageHtml: "<h1>Page</h1>",
      selectionHtml: "<b>Selection</b>",
    } as any)

    expect(result).toEqual([true])
    expect(element.focus).toHaveBeenCalled()
    const event = pastedEvent(element)
    expect(event.bubbles).toBe(true)
    expect(event.cancelable).toBe(true)
    const file = event.clipboardData!.files[0]
    expect(file.name).toBe("my-page.html")
    expect(file.type).toBe("text/html")
    expect(await readFileAsText(file)).toBe(
      "prefix <h1>Page</h1> <b>Selection</b> suffix",
    )
  })

  it("PFI-02: treats missing pageHtml/selectionHtml as empty strings", async () => {
    const element = setup()

    await runFilePaste({
      ...baseParam,
      value: `[${pageHtml}${selectionHtml}]`,
    } as any)

    expect(await readFileAsText(pastedFile(element))).toBe("[]")
  })

  it("PFI-03: pastes again until the editor takes the paste", async () => {
    // E.g. a page rendered on the server, whose editor isn't listening yet.
    let attempts = 0
    const element = setup(() => ++attempts >= 3)

    const promise = runFilePaste({ ...baseParam, value: pageHtml } as any)
    await vi.advanceTimersByTimeAsync(200)

    expect(await promise).toEqual([true])
    expect(element.dispatchEvent).toHaveBeenCalledTimes(3)
  })

  it("PFI-04: fails when no editor ever takes the paste and there is no file input", async () => {
    setup(() => false)

    const promise = runFilePaste({ ...baseParam, value: pageHtml } as any)
    await vi.advanceTimersByTimeAsync(1100)

    expect(await promise).toEqual([
      false,
      "Paste not accepted: Paste page HTML",
    ])
  })

  // jsdom's input.files only takes a real FileList, which jsdom can't build.
  const addFileInput = (parent: HTMLElement, accept = "") => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    Object.defineProperty(input, "files", { writable: true, value: null })
    input.dispatchEvent = vi.fn(() => true)
    parent.appendChild(input)
    return input
  }

  it("PFI-06: attaches through the closest file input once pasting fails for a while", async () => {
    // E.g. Claude in a tab that has never been shown takes no paste.
    const far = addFileInput(document.body)
    const composer = document.createElement("form")
    document.body.appendChild(composer)
    const element = setup(() => false)
    composer.appendChild(element)
    const imageOnly = addFileInput(composer, "image/*")
    const near = addFileInput(composer, ".html,.txt")

    const promise = runFilePaste({ ...baseParam, value: pageHtml } as any)
    await vi.advanceTimersByTimeAsync(PASTE_FALLBACK_MS - 100)
    expect(near.dispatchEvent).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)

    expect(await promise).toEqual([true])
    expect(Array.from(near.files!)[0].name).toBe("my-page.html")
    expect(
      vi.mocked(near.dispatchEvent).mock.calls.map(([e]) => e.type),
    ).toEqual(["input", "change"])
    expect(imageOnly.dispatchEvent).not.toHaveBeenCalled()
    expect(far.dispatchEvent).not.toHaveBeenCalled()
  })

  it("PFI-05: fails when the element never appears", async () => {
    const promise = runFilePaste({ ...baseParam, value: pageHtml } as any)
    await vi.advanceTimersByTimeAsync(1100)

    expect(await promise).toEqual([false, "Element not found: Paste page HTML"])
  })
})
