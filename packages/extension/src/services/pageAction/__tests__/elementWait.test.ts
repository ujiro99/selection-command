import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import {
  SelectorType,
  PAGE_ACTION_CONDITION_TYPE,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_EVENT,
} from "@/const"
import {
  waitForElement,
  evaluateCondition,
  waitForCondition,
  resolveWaitUntilCondition,
  resolveClickTarget,
  finishStalledAnimations,
  BACKGROUND_TAB_POLL,
} from "../elementWait"

vi.mock("@/const", async () => {
  const actual = await vi.importActual("@/const")
  return {
    ...actual,
    PAGE_ACTION_TIMEOUT: 1000, // Reduce timeout for faster tests
  }
})

// jsdom doesn't perform layout, so getBoundingClientRect always reports zero
// size; stub it to simulate a rendered, sized element.
function stubSize(element: HTMLElement, width = 10, height = 10) {
  element.getBoundingClientRect = vi.fn(() => ({ width, height }) as DOMRect)
}

describe("elementWait", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ""
  })

  describe("waitForElement", () => {
    it("EW-01: resolves immediately when the element already exists", async () => {
      document.body.innerHTML = `<div id="a"></div>`
      const el = await waitForElement("#a", SelectorType.css)
      expect(el?.id).toBe("a")
    })

    it("EW-02: resolves once the element appears during polling", async () => {
      const promise = waitForElement("#a", SelectorType.css, 1000)
      await vi.advanceTimersByTimeAsync(60)
      document.body.innerHTML = `<div id="a"></div>`
      await vi.advanceTimersByTimeAsync(60)

      const el = await promise
      expect(el?.id).toBe("a")
    })

    it("EW-03: resolves null after the timeout elapses without the element appearing", async () => {
      const promise = waitForElement("#missing", SelectorType.css, 200)
      await vi.advanceTimersByTimeAsync(300)

      const el = await promise
      expect(el).toBeNull()
    })

    it("EW-04: rejects when the selector is invalid (e.g. malformed XPath)", async () => {
      const promise = waitForElement("///[invalid(", SelectorType.xpath, 200)
      await expect(promise).rejects.toMatch(/Invalid XPath/)
    })
  })

  describe("evaluateCondition", () => {
    describe("conditionType: empty", () => {
      it("EW-05: true when the element is null", () => {
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.empty, null)).toBe(
          true,
        )
      })

      it("EW-06: true when an input's value is empty", () => {
        const input = document.createElement("input")
        input.value = ""
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.empty, input)).toBe(
          true,
        )
      })

      it("EW-07: false when an input's value is non-empty", () => {
        const input = document.createElement("input")
        input.value = "unsent prompt"
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.empty, input)).toBe(
          false,
        )
      })

      it("EW-08: true when a textarea's value is empty", () => {
        const textarea = document.createElement("textarea")
        textarea.value = ""
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.empty, textarea),
        ).toBe(true)
      })

      it("EW-09: true when a contenteditable element's textContent is empty", () => {
        const div = document.createElement("div")
        div.textContent = ""
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.empty, div)).toBe(
          true,
        )
      })

      it("EW-10: false when a contenteditable element's textContent is non-empty", () => {
        const div = document.createElement("div")
        div.textContent = "unsent prompt"
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.empty, div)).toBe(
          false,
        )
      })
    })

    describe("conditionType: visible", () => {
      it("EW-11: false when the element is null", () => {
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.visible, null),
        ).toBe(false)
      })

      it("EW-12: true when the element is rendered with a non-zero size", () => {
        const div = document.createElement("div")
        stubSize(div)
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.visible, div)).toBe(
          true,
        )
      })

      it("EW-13: false when the element has zero size (not rendered)", () => {
        const div = document.createElement("div")
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.visible, div)).toBe(
          false,
        )
      })

      it("EW-14: false when the element is display:none", () => {
        const div = document.createElement("div")
        stubSize(div)
        div.style.display = "none"
        expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.visible, div)).toBe(
          false,
        )
      })
    })

    describe("conditionType: clickable", () => {
      it("EW-14b: false when the element is null", () => {
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.clickable, null),
        ).toBe(false)
      })

      it("EW-14c: true when the element is enabled, visible, and hit-testable", () => {
        const button = document.createElement("button")
        stubSize(button)
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.clickable, button),
        ).toBe(true)
      })

      it("EW-14d: false when the element is disabled", () => {
        const button = document.createElement("button")
        button.disabled = true
        stubSize(button)
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.clickable, button),
        ).toBe(false)
      })

      it("EW-14e: false when the element is display:none", () => {
        const button = document.createElement("button")
        stubSize(button)
        button.style.display = "none"
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.clickable, button),
        ).toBe(false)
      })

      it("EW-14f: false when the element has zero size (not rendered)", () => {
        const button = document.createElement("button")
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.clickable, button),
        ).toBe(false)
      })

      it("EW-14g: false when the element has pointer-events:none", () => {
        const button = document.createElement("button")
        stubSize(button)
        button.style.pointerEvents = "none"
        expect(
          evaluateCondition(PAGE_ACTION_CONDITION_TYPE.clickable, button),
        ).toBe(false)
      })
    })
  })

  describe("conditionType: notEmpty", () => {
    it("EW-14h: false when the element is null or has no text", () => {
      document.body.innerHTML = `<input id="a" value="" />`
      const input = document.querySelector("#a") as HTMLInputElement
      expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.notEmpty, null)).toBe(
        false,
      )
      expect(
        evaluateCondition(PAGE_ACTION_CONDITION_TYPE.notEmpty, input),
      ).toBe(false)
    })

    it("EW-14i: true when the element has text", () => {
      document.body.innerHTML = `<div id="a" contenteditable>prompt</div>`
      const div = document.querySelector("#a") as HTMLElement
      expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.notEmpty, div)).toBe(
        true,
      )
    })
  })

  describe("conditionType: hidden", () => {
    it("EW-14j: true when the element is null or not visible", () => {
      document.body.innerHTML = `<div id="a" style="display:none"></div>`
      const div = document.querySelector("#a") as HTMLElement
      stubSize(div)
      expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.hidden, null)).toBe(
        true,
      )
      expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.hidden, div)).toBe(
        true,
      )
    })

    it("EW-14k: false when the element is visible", () => {
      document.body.innerHTML = `<div id="a"></div>`
      const div = document.querySelector("#a") as HTMLElement
      stubSize(div)
      expect(evaluateCondition(PAGE_ACTION_CONDITION_TYPE.hidden, div)).toBe(
        false,
      )
    })
  })

  describe("waitForCondition", () => {
    it("EW-15: resolves true once the condition becomes satisfied during polling", async () => {
      document.body.innerHTML = `<input id="a" value="unsent prompt" />`
      const input = document.querySelector("#a") as HTMLInputElement

      const promise = waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.empty,
        "#a",
        SelectorType.css,
        1000,
      )
      await vi.advanceTimersByTimeAsync(60)
      expect(await Promise.race([promise, Promise.resolve("pending")])).toBe(
        "pending",
      )

      input.value = ""
      await vi.advanceTimersByTimeAsync(60)

      expect((await promise).satisfied).toBe(true)
    })

    it("EW-15b: resolves without waiting for a polling interval when the condition already holds", async () => {
      document.body.innerHTML = `<input id="a" value="" />`

      const promise = waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.empty,
        "#a",
        SelectorType.css,
        1000,
      )
      // Flush microtasks only; the first polling interval (50ms) never fires.
      await vi.advanceTimersByTimeAsync(0)
      expect(
        await Promise.race([promise, Promise.resolve("pending")]),
      ).toMatchObject({ satisfied: true })
    })

    it("EW-15c: rejects and stops polling when the XPath is invalid", async () => {
      const clearSpy = vi.spyOn(globalThis, "clearInterval")

      await expect(
        waitForCondition(
          PAGE_ACTION_CONDITION_TYPE.clickable,
          "///[invalid(",
          SelectorType.xpath,
          1000,
        ),
      ).rejects.toEqual(expect.any(String))
      expect(clearSpy).toHaveBeenCalled()
      clearSpy.mockRestore()
    })

    it("EW-15c2: treats an invalid CSS selector as no match instead of rejecting", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
      try {
        const promise = waitForCondition(
          PAGE_ACTION_CONDITION_TYPE.clickable,
          "[[invalid",
          SelectorType.css,
          1000,
        )
        await vi.advanceTimersByTimeAsync(1100)
        await expect(promise).resolves.toMatchObject({
          satisfied: false,
          reasons: ["element-not-found"],
        })
      } finally {
        warn.mockRestore()
      }
    })

    it("EW-15d: picks the match that satisfies the condition when the first match does not", async () => {
      // e.g. Claude: the voice mode button matches the submit selectors first
      // but is hidden once a prompt is typed; the send button is visible.
      document.body.innerHTML = `<button id="voice" class="brand"></button><button id="send" class="split"></button>`
      const send = document.querySelector("#send") as HTMLButtonElement
      stubSize(send)

      const promise = waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        ".brand, .split",
        SelectorType.css,
        1000,
      )
      await vi.advanceTimersByTimeAsync(0)

      const result = await promise
      expect(result.satisfied).toBe(true)
      expect(result.element).toBe(send)
    })

    it("EW-15e: waits for the first visible match instead of taking another visible match that already satisfies the condition", async () => {
      // e.g. Gemini: the send button is briefly disabled after typing while
      // the mic button, also matched by the submit selectors, is clickable.
      document.body.innerHTML = `<button id="send" class="send" disabled></button><button id="mic" class="mic"></button>`
      const send = document.querySelector("#send") as HTMLButtonElement
      stubSize(send)
      stubSize(document.querySelector("#mic") as HTMLElement)

      const promise = waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        ".send, .mic",
        SelectorType.css,
        1000,
      )
      await vi.advanceTimersByTimeAsync(200)
      expect(await Promise.race([promise, Promise.resolve("pending")])).toBe(
        "pending",
      )
      send.disabled = false
      await vi.advanceTimersByTimeAsync(100)

      const result = await promise
      expect(result.satisfied).toBe(true)
      expect(result.element).toBe(send)
    })

    it("EW-16: resolves false after the timeout elapses without the condition being met", async () => {
      document.body.innerHTML = `<input id="a" value="unsent prompt" />`

      const promise = waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.empty,
        "#a",
        SelectorType.css,
        200,
      )
      await vi.advanceTimersByTimeAsync(300)

      expect((await promise).satisfied).toBe(false)
    })

    it("EW-16b: uses the default timeout for conditionType=clickable when no explicit timeout is given", async () => {
      document.body.innerHTML = `<button id="a" disabled></button>`
      stubSize(document.querySelector("#a") as HTMLButtonElement)

      // PAGE_ACTION_TIMEOUT is mocked to 1000ms above; clickable no longer
      // gets an implicit longer timeout (that's now the caller's job), so it
      // should time out around 1000ms.
      const promise = waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        "#a",
        SelectorType.css,
      )
      await vi.advanceTimersByTimeAsync(1100)

      expect((await promise).satisfied).toBe(false)
    })
  })

  describe("resolveWaitUntilCondition", () => {
    it("EW-19: resolves without an error once the element becomes clickable", async () => {
      document.body.innerHTML = `<button id="submit" disabled></button>`
      const button = document.querySelector("#submit") as HTMLButtonElement
      stubSize(button)

      const promise = resolveWaitUntilCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        "#submit",
        SelectorType.css,
        "Submit",
      )
      await vi.advanceTimersByTimeAsync(60)

      button.disabled = false
      await vi.advanceTimersByTimeAsync(60)

      expect(await promise).toEqual({ element: button })
    })

    it("EW-20: returns a 'not clickable' error describing why when the element stays disabled, respecting an explicit timeout", async () => {
      document.body.innerHTML = `<button id="submit" disabled></button>`
      const button = document.querySelector("#submit") as HTMLButtonElement
      stubSize(button)

      // Passing an explicit timeout (as a caller like aiPrompt.ts would)
      // controls how long this waits, independent of the default TIMEOUT.
      const promise = resolveWaitUntilCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        "#submit",
        SelectorType.css,
        "Submit",
        500,
      )
      await vi.advanceTimersByTimeAsync(600)

      expect(await promise).toEqual({
        error: "Element not clickable (disabled): Submit",
        element: null,
      })
    })

    it("EW-21: returns a 'not found' error when the element never appears", async () => {
      const promise = resolveWaitUntilCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        "#missing",
        SelectorType.css,
        "Submit",
        500,
      )
      await vi.advanceTimersByTimeAsync(600)

      expect(await promise).toEqual({
        error: "Element not found: Submit",
        element: null,
      })
    })

    it("EW-21b: never fails for non-clickable condition types, even on timeout", async () => {
      document.body.innerHTML = `<input id="a" value="unsent prompt" />`

      const promise = resolveWaitUntilCondition(
        PAGE_ACTION_CONDITION_TYPE.empty,
        "#a",
        SelectorType.css,
        "Submit",
      )
      await vi.advanceTimersByTimeAsync(1100)

      expect(await promise).toEqual({ element: null })
    })
  })

  describe("resolveWaitUntilCondition: notEmpty", () => {
    it("EW-21c: returns an error when the element stays empty", async () => {
      document.body.innerHTML = `<input id="a" value="" />`

      const promise = resolveWaitUntilCondition(
        PAGE_ACTION_CONDITION_TYPE.notEmpty,
        "#a",
        SelectorType.css,
        "Submit",
        500,
      )
      await vi.advanceTimersByTimeAsync(600)

      expect(await promise).toEqual({
        error: "Element stayed empty: Submit",
        element: null,
      })
    })
  })

  describe("resolveClickTarget", () => {
    // The ChatGPT fallback Submit: skip when the input is empty (the
    // service auto-submitted), waiting for that only while the login
    // button is shown; otherwise click a clickable submit button.
    const fallbackClick = (waitWhen?: string) =>
      ({
        type: PAGE_ACTION_EVENT.click,
        label: "Submit (fallback)",
        selector: ".send, .stop",
        selectorType: SelectorType.css,
        condition: {
          actionType: PAGE_ACTION_CONDITION_ACTION.skip,
          conditionType: PAGE_ACTION_CONDITION_TYPE.empty,
          selector: "#prompt",
          selectorType: SelectorType.css,
          waitMs: 1000,
          waitWhen,
        },
        waitClickableMs: 1000,
      }) as any

    // The waits find the target themselves in these cases.
    const noLookup = async () => null

    it("RCT-01: skips at once when the input is empty and there is no waitWhen", async () => {
      document.body.innerHTML = `<input id="prompt" value="" /><button class="stop"></button>`
      stubSize(document.querySelector(".stop") as HTMLElement)

      const promise = resolveClickTarget(fallbackClick(), noLookup)
      await vi.advanceTimersByTimeAsync(0)

      expect(await promise).toEqual({ skip: true, element: null })
    })

    it("RCT-02: while waitWhen matches, waits for the auto-submit to empty the input and skips", async () => {
      document.body.innerHTML = `<button data-login-button></button><input id="prompt" value="hello" /><button class="send"></button>`
      const input = document.querySelector("#prompt") as HTMLInputElement
      stubSize(document.querySelector(".send") as HTMLElement)

      const promise = resolveClickTarget(
        fallbackClick("button[data-login-button]"),
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(300)
      input.value = "" // the service auto-submits
      await vi.advanceTimersByTimeAsync(100)

      expect(await promise).toEqual({ skip: true, element: null })
    })

    it("RCT-03: returns the clickable submit button at once when waitWhen does not match", async () => {
      document.body.innerHTML = `<input id="prompt" value="hello" /><button class="send"></button>`
      const send = document.querySelector(".send") as HTMLElement
      stubSize(send)

      const promise = resolveClickTarget(
        fallbackClick("button[data-login-button]"),
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(0)

      expect(await promise).toEqual({ skip: false, element: send })
    })

    it("RCT-04: returns the submit button after the wait when waitWhen matches but the input stays filled", async () => {
      document.body.innerHTML = `<button data-login-button></button><input id="prompt" value="hello" /><button class="send"></button>`
      const send = document.querySelector(".send") as HTMLElement
      stubSize(send)

      const promise = resolveClickTarget(
        fallbackClick("button[data-login-button]"),
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(500)
      expect(await Promise.race([promise, Promise.resolve("pending")])).toBe(
        "pending",
      )
      await vi.advanceTimersByTimeAsync(600)

      expect(await promise).toEqual({ skip: false, element: send })
    })

    it("RCT-06: while waitWhen does not match, waits for the prompt to be filled in and then returns the submit button", async () => {
      // e.g. ChatGPT logged in: the input is still empty when the step runs.
      document.body.innerHTML = `<input id="prompt" value="" /><button class="send"></button>`
      const input = document.querySelector("#prompt") as HTMLInputElement
      const send = document.querySelector(".send") as HTMLElement
      stubSize(send)

      const promise = resolveClickTarget(
        fallbackClick("button[data-login-button]"),
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(300)
      expect(await Promise.race([promise, Promise.resolve("pending")])).toBe(
        "pending",
      )
      input.value = "hello" // the service fills in the prompt
      await vi.advanceTimersByTimeAsync(100)

      expect(await promise).toEqual({ skip: false, element: send })
    })

    it("RCT-07: skips when the waitWhen element appears late and the input then stays empty", async () => {
      // e.g. ChatGPT logged out: the login button renders after the step runs.
      document.body.innerHTML = `<input id="prompt" value="" /><button class="send"></button>`
      stubSize(document.querySelector(".send") as HTMLElement)

      const promise = resolveClickTarget(
        fallbackClick("button[data-login-button]"),
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(300)
      document.body.insertAdjacentHTML(
        "afterbegin",
        `<button data-login-button></button>`,
      )
      await vi.advanceTimersByTimeAsync(100)

      expect(await promise).toEqual({ skip: true, element: null })
    })

    it("RCT-08: skips after the timeout when neither the waitWhen element nor the prompt appears", async () => {
      document.body.innerHTML = `<input id="prompt" value="" /><button class="send"></button>`
      stubSize(document.querySelector(".send") as HTMLElement)

      const promise = resolveClickTarget(
        fallbackClick("button[data-login-button]"),
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(1500)
      expect(await Promise.race([promise, Promise.resolve("pending")])).toBe(
        "pending",
      )
      await vi.advanceTimersByTimeAsync(700)

      expect(await promise).toEqual({ skip: true, element: null })
    })

    it("RCT-09: with a notEmpty condition, clicks the send button shown once the prompt is filled in, not the voice button shown before", async () => {
      // e.g. Claude: the voice mode button is shown while the input is empty.
      document.body.innerHTML = `<div id="prompt" contenteditable></div><button class="voice"></button><button class="send" style="display:none"></button>`
      const input = document.querySelector("#prompt") as HTMLElement
      const voice = document.querySelector(".voice") as HTMLElement
      const send = document.querySelector(".send") as HTMLElement
      stubSize(voice)
      stubSize(send)

      const promise = resolveClickTarget(
        {
          type: PAGE_ACTION_EVENT.click,
          label: "Submit",
          selector: ".voice, .send",
          selectorType: SelectorType.css,
          condition: {
            actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
            conditionType: PAGE_ACTION_CONDITION_TYPE.notEmpty,
            selector: "#prompt",
            selectorType: SelectorType.css,
            timeout: 1000,
          },
          waitClickableMs: 1000,
        } as any,
        noLookup,
      )
      await vi.advanceTimersByTimeAsync(300)
      input.textContent = "hello"
      voice.style.display = "none"
      send.style.display = ""
      await vi.advanceTimersByTimeAsync(100)

      expect(await promise).toEqual({ skip: false, element: send })
    })

    // e.g. Gemini: the send button is enabled while the attachment uploads.
    const uploadClick = {
      type: PAGE_ACTION_EVENT.click,
      label: "Submit",
      selector: ".send",
      selectorType: SelectorType.css,
      condition: {
        actionType: PAGE_ACTION_CONDITION_ACTION.waitUntil,
        conditionType: PAGE_ACTION_CONDITION_TYPE.hidden,
        selector: ".spinner",
        selectorType: SelectorType.css,
        timeout: 1000,
      },
      waitClickableMs: 1000,
    } as any

    it("RCT-10: with a hidden condition, returns the enabled send button only after the upload indicator is gone", async () => {
      document.body.innerHTML = `<div class="spinner"></div><button class="send"></button>`
      const spinner = document.querySelector(".spinner") as HTMLElement
      const send = document.querySelector(".send") as HTMLElement
      stubSize(spinner)
      stubSize(send)

      let settled = false
      const promise = resolveClickTarget(uploadClick, noLookup).then((r) => {
        settled = true
        return r
      })
      await vi.advanceTimersByTimeAsync(300)
      expect(settled).toBe(false)

      spinner.remove()
      await vi.advanceTimersByTimeAsync(100)

      expect(await promise).toEqual({ skip: false, element: send })
    })

    it("RCT-11: with a hidden condition, returns an error instead of clicking while the upload indicator stays", async () => {
      document.body.innerHTML = `<div class="spinner"></div><button class="send"></button>`
      stubSize(document.querySelector(".spinner") as HTMLElement)
      stubSize(document.querySelector(".send") as HTMLElement)

      const promise = resolveClickTarget(uploadClick, noLookup)
      await vi.advanceTimersByTimeAsync(1200)

      expect(await promise).toEqual({
        skip: false,
        error: "Element stayed visible: Submit",
        element: null,
      })
    })

    it("RCT-05: returns an error when the submit button never becomes clickable", async () => {
      document.body.innerHTML = `<input id="prompt" value="hello" /><button class="send" disabled></button>`
      stubSize(document.querySelector(".send") as HTMLElement)

      const promise = resolveClickTarget(fallbackClick(), noLookup)
      await vi.advanceTimersByTimeAsync(2200)

      expect(await promise).toEqual({
        skip: false,
        error: "Element not clickable (disabled): Submit (fallback)",
        element: null,
      })
    })
  })

  describe("finishStalledAnimations", () => {
    // jsdom has no Web Animations API.
    class FakeAnimation {
      playState: string
      effect: { getComputedTiming: () => { endTime: number } }
      finish: () => void
      constructor(
        playState: string,
        endTime: number,
        onFinish: () => void = () => {},
      ) {
        this.playState = playState
        this.effect = { getComputedTiming: () => ({ endTime }) }
        this.finish = vi.fn(() => {
          this.playState = "finished"
          onFinish()
        })
      }
    }
    let animations: FakeAnimation[] = []

    const setHidden = (hidden: boolean) =>
      vi.spyOn(document, "hidden", "get").mockReturnValue(hidden)

    beforeEach(() => {
      animations = []
      Object.defineProperty(document, "getAnimations", {
        configurable: true,
        value: () => animations,
      })
      setHidden(true)
    })

    afterEach(() => {
      Reflect.deleteProperty(document, "getAnimations")
      vi.restoreAllMocks()
    })

    it("EW-22: finishes only the running, finite animations in a hidden tab", () => {
      const running = new FakeAnimation("running", 200)
      const finished = new FakeAnimation("finished", 200)
      const infinite = new FakeAnimation("running", Infinity)
      animations = [running, finished, infinite]

      finishStalledAnimations()

      expect(running.finish).toHaveBeenCalled()
      expect(finished.finish).not.toHaveBeenCalled()
      // An infinite animation (e.g. a loading glow) has no end to jump to.
      expect(infinite.finish).not.toHaveBeenCalled()
    })

    it("EW-23: leaves animations alone in a visible tab", () => {
      setHidden(false)
      const running = new FakeAnimation("running", 200)
      animations = [running]

      finishStalledAnimations()

      expect(running.finish).not.toHaveBeenCalled()
    })

    it("EW-24: a background-tab wait sees a send button whose fade-in is stalled", async () => {
      // Hidden tabs never advance an animation, so the button would stay at
      // opacity 0, and another visible match (Gemini's mic) be clicked.
      document.body.innerHTML = `<button class="send" style="opacity: 0"></button><button class="mic"></button>`
      const send = document.querySelector(".send") as HTMLElement
      stubSize(send)
      stubSize(document.querySelector(".mic") as HTMLElement)
      animations = [
        new FakeAnimation("running", 200, () => (send.style.opacity = "1")),
      ]

      const result = await waitForCondition(
        PAGE_ACTION_CONDITION_TYPE.clickable,
        ".send, .mic",
        SelectorType.css,
        500,
        BACKGROUND_TAB_POLL,
      )

      expect(result).toMatchObject({ satisfied: true, element: send })
    })
  })
})
