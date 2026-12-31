import { describe, it, expect, vi } from "vitest"
import { PAGE_ACTION_EVENT, SelectorType } from "@/const"
import {
  convReadableKeysToSymbols,
  convSymbolsToReadableKeys,
  createPasteFile,
  decodeImageDataUrl,
  dropFileInto,
} from "../helper"
import { INSERT, toInsertTemplate } from "../insertSymbols"
import { runViaPort } from "../serviceWorker-sidePanel"
import { TabCommand, PortReply } from "@/services/ipc"
import type { PageAction } from "../pageActionTypes"

// Valid 1x1 PNG (67 bytes)
const VALID_1X1_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
const VALID_1X1_PNG_DATA_URL = `data:image/png;base64,${VALID_1X1_PNG_BASE64}`

describe("Page Action capturedImage runtime input", () => {
  it("decodes a valid PNG data URL into exact binary bytes with PNG signature", () => {
    const bytes = decodeImageDataUrl(VALID_1X1_PNG_DATA_URL)
    expect(Array.from(bytes.slice(0, 8))).toEqual([
      137, 80, 78, 71, 13, 10, 26, 10,
    ])
    expect(bytes.length).toBeGreaterThan(50)
  })

  it("rejects malformed or non-image data URLs", () => {
    expect(() => decodeImageDataUrl("not-a-data-url")).toThrow()
    expect(() =>
      decodeImageDataUrl("data:text/plain;base64,SGVsbG8="),
    ).toThrow()
  })

  it("creates a binary File when value is {{CapturedImage}} and runtime capturedImage is provided", () => {
    const param: PageAction.FilePasteExec = {
      type: PAGE_ACTION_EVENT.filePaste,
      label: "Upload screenshot",
      selector: "#editor",
      selectorType: SelectorType.css,
      value: toInsertTemplate(INSERT.CAPTURED_IMAGE),
      fileName: "ignored.txt",
      fileType: "text/plain",
      capturedImage: {
        dataUrl: VALID_1X1_PNG_DATA_URL,
        fileName: "region.png",
        fileType: "image/png",
      },
    }

    const file = createPasteFile(param)
    expect(file.name).toBe("region.png")
    expect(file.type).toBe("image/png")
    expect(file.size).toBe(decodeImageDataUrl(VALID_1X1_PNG_DATA_URL).length)
  })

  it("preserves existing HTML/text filePaste interpolation unchanged", () => {
    const param: PageAction.FilePasteExec = {
      type: PAGE_ACTION_EVENT.filePaste,
      label: "Paste HTML",
      selector: "#editor",
      selectorType: SelectorType.css,
      value: `<div>${toInsertTemplate(INSERT.SELECTION_HTML)}</div>`,
      fileName: "selection.html",
      fileType: "text/html",
      selectionHtml: "<b>Hello</b>",
    }

    const file = createPasteFile(param)
    expect(file.name).toBe("selection.html")
    expect(file.type).toBe("text/html")
    expect(file.size).toBe("<div><b>Hello</b></div>".length)
  })

  it("dispatches a cancelable drop event via dropFileInto fallback", () => {
    const target = document.createElement("div")
    let accepted = false
    target.addEventListener("drop", (e) => {
      e.preventDefault()
      accepted = true
    })
    const file = new File([new Uint8Array([1, 2, 3])], "region.png", {
      type: "image/png",
    })
    // jsdom lacks DragEvent; polyfill minimally for unit verification
    if (typeof globalThis.DragEvent === "undefined") {
      class MockDragEvent extends Event {
        dataTransfer: DataTransfer | null
        constructor(type: string, init?: { dataTransfer?: DataTransfer | null; bubbles?: boolean; cancelable?: boolean }) {
          super(type, init)
          this.dataTransfer = init?.dataTransfer ?? null
        }
      }
      ;(globalThis as unknown as { DragEvent: typeof MockDragEvent }).DragEvent = MockDragEvent
    }

    expect(dropFileInto(target, file)).toBe(true)
    expect(accepted).toBe(true)
  })

  it("round-trips {{CapturedImage}} through readable key converters", () => {
    const template = toInsertTemplate(INSERT.CAPTURED_IMAGE)
    const readable = convSymbolsToReadableKeys(template)
    expect(convReadableKeysToSymbols(readable)).toBe(template)
  })

  it("forwards capturedImage only to filePaste steps in runViaPort (side panel)", async () => {
    const posted: Array<Record<string, unknown>> = []
    let onMsgListener: ((msg: Record<string, unknown>) => void) | null = null
    const port = {
      postMessage: vi.fn((msg: Record<string, unknown>) => {
        posted.push(msg)
        queueMicrotask(() => {
          onMsgListener?.({
            id: msg.id,
            command: PortReply.response,
            result: { result: true },
          })
        })
      }),
      onMessage: {
        addListener: vi.fn((fn) => {
          onMsgListener = fn
        }),
        removeListener: vi.fn(),
      },
    } as unknown as chrome.runtime.Port

    const img = {
      dataUrl: VALID_1X1_PNG_DATA_URL,
      fileName: "region.png",
      fileType: "image/png",
    }

    runViaPort(port, {
      url: "https://example.com",
      selectedText: "",
      srcUrl: "https://source.example",
      clipboardText: "",
      capturedImage: img,
      steps: [
        {
          id: "s1",
          delayMs: 0,
          skipRenderWait: false,
          param: {
            type: PAGE_ACTION_EVENT.click,
            label: "Open",
            selector: "#open",
            selectorType: SelectorType.css,
          },
        },
        {
          id: "s2",
          delayMs: 0,
          skipRenderWait: false,
          param: {
            type: PAGE_ACTION_EVENT.filePaste,
            label: "Attach",
            selector: "#editor",
            selectorType: SelectorType.css,
            value: toInsertTemplate(INSERT.CAPTURED_IMAGE),
            fileName: "region.png",
            fileType: "image/png",
          },
        },
      ],
    })

    await new Promise((r) => setTimeout(r, 30))
    expect(posted).toHaveLength(2)
    expect(posted[0].command).toBe(TabCommand.execPageAction)
    expect((posted[0].param as Record<string, unknown>).capturedImage).toBeUndefined()
    expect((posted[1].param as Record<string, unknown>).capturedImage).toEqual(img)
  })
})
