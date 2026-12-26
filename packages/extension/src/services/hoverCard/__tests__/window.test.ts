import { describe, it, expect, vi, beforeEach } from "vitest"
import type { HoverCardWindowState } from "../window"

const { store } = vi.hoisted(() => ({
  store: { get: vi.fn(), set: vi.fn(), subscribe: vi.fn() },
}))
vi.mock("../sessionStore", () => ({ createSessionStore: () => store }))

import { HoverCardWindowStore } from "../window"

const state: HoverCardWindowState = {
  windowId: 1,
  commandId: "cmd-1",
  option: { provider: "translate" },
  title: "Translate",
  selection: {
    // In another order than the page makes them, as storage returns them.
    blocks: [{ depth: 1, kind: "listItem", text: "Apple" }],
    pageLang: "en",
    text: "Apple",
  },
}

describe("HoverCardWindowStore.updateSelection", () => {
  beforeEach(() => {
    store.get.mockReset().mockResolvedValue(state)
    store.set.mockReset()
  })

  it("HC-WS-01: 正常系: 選択を丸ごと置き換え、前の構造を残さない", async () => {
    const selection = { text: "Banana", pageLang: "en" }
    await HoverCardWindowStore.updateSelection(selection)
    expect(store.set).toHaveBeenCalledWith({ ...state, selection })
  })

  it("HC-WS-02: 境界値: キーの順序だけが違う同じ選択では書き込まない", async () => {
    await HoverCardWindowStore.updateSelection({
      text: "Apple",
      pageLang: "en",
      blocks: [
        { kind: "listItem", text: "Apple", depth: 1, marker: undefined },
      ],
    })
    expect(store.set).not.toHaveBeenCalled()
  })

  it("HC-WS-03: 境界値: ウィンドウの作成中は書き込まない", async () => {
    store.get.mockResolvedValue({ ...state, windowId: null })
    await HoverCardWindowStore.updateSelection({ text: "Banana" })
    expect(store.set).not.toHaveBeenCalled()
  })
})
