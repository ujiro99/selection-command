import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  openSidePanel,
  closeSidePanel,
  updateSidePanelUrl,
  setSidePanelUrlDirectly,
  markSidePanelClosed,
} from "@/services/chrome"
import { readOffscreenClipboard } from "@/services/offscreenClipboard"
import { Ipc } from "@/services/ipc"
import {
  SIDE_PANEL_RELAY_PATH,
  buildRelayPath,
  markDirectUrlSupported,
  __test as sidePanelUrlTest,
} from "@/services/sidePanelUrl"

vi.mock("@/services/offscreenClipboard", () => ({
  readOffscreenClipboard: vi.fn(),
}))

// Replace chrome.sidePanel to emulate browsers with/without the API.
const setSidePanel = (value: unknown) => {
  ;(chrome as unknown as { sidePanel: unknown }).sidePanel = value
}

const originalSidePanel = chrome.sidePanel

const createSidePanelMock = (withClose = true) => ({
  open: vi.fn().mockResolvedValue(undefined),
  setOptions: vi.fn().mockResolvedValue(undefined),
  ...(withClose ? { close: vi.fn().mockResolvedValue(undefined) } : {}),
})

describe("chrome.ts side panel functions", () => {
  let sidePanel: ReturnType<typeof createSidePanelMock>

  beforeEach(() => {
    vi.useFakeTimers()
    sidePanel = createSidePanelMock()
    setSidePanel(sidePanel)
    sidePanelUrlTest.reset()
  })

  afterEach(() => {
    vi.useRealTimers()
    setSidePanel(originalSidePanel)
  })

  describe("openSidePanel", () => {
    it("CSP-OP-01: 正常系: 中継ページを path に指定して setOptions と open を呼び出す", async () => {
      const result = await openSidePanel({
        url: "https://example.com",
        tabId: 1,
      })

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        path: buildRelayPath("https://example.com", 1),
        enabled: true,
      })
      expect(sidePanel.open).toHaveBeenCalledWith({ tabId: 1 })
      expect(result).toEqual({ tabId: 1, url: "https://example.com" })
    })

    it("CSP-OP-03: 正常系: URL の直接指定が検出済みなら URL をそのまま path に指定する", async () => {
      await markDirectUrlSupported()

      await openSidePanel({ url: "https://example.com", tabId: 1 })

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        path: "https://example.com",
        enabled: true,
      })
    })

    it("CSP-OP-04: 正常系: 事前オープン済みなら setOptions だけを呼び出す", async () => {
      const result = await openSidePanel(
        { url: "https://example.com", tabId: 1 },
        true,
      )

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        path: buildRelayPath("https://example.com", 1),
        enabled: true,
      })
      expect(sidePanel.open).not.toHaveBeenCalled()
      expect(result).toEqual({ tabId: 1, url: "https://example.com" })
    })

    describe("クリップボードを使う URL", () => {
      const urlParam = {
        searchUrl: "https://example.com/search?q=%s",
        selectionText: "",
        selectionFromClipboard: true,
      }
      const expectedUrl = "https://example.com/search?q=clip+text"

      beforeEach(() => {
        vi.mocked(readOffscreenClipboard).mockResolvedValue({
          data: "clip text",
        })
      })

      it("CSP-OP-05: 正常系: 中継ページで先に開き、Service Worker で読んだクリップボードで path を設定する", async () => {
        const result = await openSidePanel({ url: urlParam, tabId: 1 })

        // open() is called before the clipboard is read, with the relay page.
        expect(sidePanel.setOptions).toHaveBeenNthCalledWith(1, {
          tabId: 1,
          path: SIDE_PANEL_RELAY_PATH,
          enabled: true,
        })
        expect(sidePanel.open).toHaveBeenCalledWith({ tabId: 1 })
        expect(sidePanel.open.mock.invocationCallOrder[0]).toBeLessThan(
          vi.mocked(readOffscreenClipboard).mock.invocationCallOrder[0],
        )
        expect(sidePanel.setOptions).toHaveBeenNthCalledWith(2, {
          tabId: 1,
          path: buildRelayPath(expectedUrl, 1),
          enabled: true,
        })
        expect(result).toEqual({
          tabId: 1,
          url: expectedUrl,
          clipboardText: "clip text",
        })
      })

      it("CSP-OP-06: 正常系: 事前オープン済みなら open せず、クリップボードで path を設定する", async () => {
        const result = await openSidePanel({ url: urlParam, tabId: 1 }, true)

        expect(sidePanel.open).not.toHaveBeenCalled()
        expect(sidePanel.setOptions).toHaveBeenCalledTimes(1)
        expect(sidePanel.setOptions).toHaveBeenCalledWith({
          tabId: 1,
          path: buildRelayPath(expectedUrl, 1),
          enabled: true,
        })
        expect(result).toEqual({
          tabId: 1,
          url: expectedUrl,
          clipboardText: "clip text",
        })
      })

      it("CSP-OP-07: 異常系: クリップボードを読めなければトーストを表示する", async () => {
        vi.mocked(readOffscreenClipboard).mockResolvedValue({
          data: undefined,
          err: "failed",
        })
        const connection = vi.spyOn(Ipc, "ensureConnection").mockResolvedValue()
        const sendTab = vi.spyOn(Ipc, "sendTab").mockResolvedValue(undefined)
        try {
          const result = await openSidePanel({ url: urlParam, tabId: 1 }, true)
          // The failed read is not passed on, so the page action reads again.
          expect(result).not.toHaveProperty("clipboardText")
          await vi.waitFor(() =>
            expect(sendTab).toHaveBeenCalledWith(
              1,
              "showToast",
              expect.any(Object),
            ),
          )
        } finally {
          connection.mockRestore()
          sendTab.mockRestore()
        }
      })

      it("CSP-OP-08: 境界値: クリップボードを読む間に同じタブで次の呼び出しがあれば path を上書きしない", async () => {
        let resolveClipboard: (v: { data: string }) => void = () => {}
        vi.mocked(readOffscreenClipboard).mockReturnValueOnce(
          new Promise((resolve) => {
            resolveClipboard = resolve
          }),
        )

        const first = openSidePanel({ url: urlParam, tabId: 1 }, true)
        await vi.waitFor(() =>
          expect(readOffscreenClipboard).toHaveBeenCalled(),
        )
        const second = await openSidePanel(
          { url: "https://example.com/next", tabId: 1 },
          true,
        )
        resolveClipboard({ data: "clip text" })
        const result = await first

        expect(result).toEqual({ tabId: undefined })
        expect(second).toEqual({ tabId: 1, url: "https://example.com/next" })
        expect(sidePanel.setOptions).toHaveBeenCalledTimes(1)
        expect(sidePanel.setOptions).toHaveBeenLastCalledWith({
          tabId: 1,
          path: buildRelayPath("https://example.com/next", 1),
          enabled: true,
        })
      })

      /** Makes the next clipboard read wait until the returned resolver is called. */
      const holdClipboard = () => {
        let resolve: (v: {
          data: string | undefined
          err?: string
        }) => void = () => {}
        vi.mocked(readOffscreenClipboard).mockReturnValueOnce(
          new Promise((r) => {
            resolve = r
          }),
        )
        return (v: { data: string | undefined; err?: string }) => resolve(v)
      }

      it("CSP-OP-09: 境界値: 次の呼び出しが open に失敗したら、クリップボードを読んだ呼び出しが path を設定する", async () => {
        const resolveClipboard = holdClipboard()
        const first = openSidePanel({ url: urlParam, tabId: 1 }, true)
        await vi.waitFor(() =>
          expect(readOffscreenClipboard).toHaveBeenCalled(),
        )

        sidePanel.open.mockRejectedValueOnce(new Error("no user gesture"))
        await expect(
          openSidePanel({ url: "https://example.com/next", tabId: 1 }),
        ).rejects.toThrow("no user gesture")
        resolveClipboard({ data: "clip text" })

        expect(await first).toEqual({
          tabId: 1,
          url: expectedUrl,
          clipboardText: "clip text",
        })
        expect(sidePanel.setOptions).toHaveBeenLastCalledWith({
          tabId: 1,
          path: buildRelayPath(expectedUrl, 1),
          enabled: true,
        })
      })

      it("CSP-OP-10: 境界値: クリップボードを読む間にサイドパネルが閉じられたら path を設定しない", async () => {
        const resolveClipboard = holdClipboard()
        const first = openSidePanel({ url: urlParam, tabId: 1 }, true)
        await vi.waitFor(() =>
          expect(readOffscreenClipboard).toHaveBeenCalled(),
        )

        markSidePanelClosed(1)
        resolveClipboard({ data: "clip text" })

        expect(await first).toEqual({ tabId: undefined })
        expect(sidePanel.setOptions).not.toHaveBeenCalled()
      })

      it("CSP-OP-11: 境界値: 取り下げた呼び出しではクリップボードのエラーを表示しない", async () => {
        const connection = vi.spyOn(Ipc, "ensureConnection").mockResolvedValue()
        const sendTab = vi.spyOn(Ipc, "sendTab").mockResolvedValue(undefined)
        try {
          const resolveClipboard = holdClipboard()
          const first = openSidePanel({ url: urlParam, tabId: 1 }, true)
          await vi.waitFor(() =>
            expect(readOffscreenClipboard).toHaveBeenCalled(),
          )

          await openSidePanel(
            { url: "https://example.com/next", tabId: 1 },
            true,
          )
          resolveClipboard({ data: undefined, err: "failed" })

          expect(await first).toEqual({ tabId: undefined })
          await vi.advanceTimersByTimeAsync(100)
          expect(sendTab).not.toHaveBeenCalledWith(
            1,
            "showToast",
            expect.any(Object),
          )
        } finally {
          connection.mockRestore()
          sendTab.mockRestore()
        }
      })
    })

    it("CSP-OP-02: 異常系: API 非対応時は reject し API を呼び出さない", async () => {
      setSidePanel(undefined)

      await expect(
        openSidePanel({ url: "https://example.com", tabId: 1 }),
      ).rejects.toThrow("not supported")
    })
  })

  describe("closeSidePanel", () => {
    it("CSP-CL-04: 正常系: アニメーション後に shouldDisable が false なら無効化しない", async () => {
      const promise = closeSidePanel(1, () => false)
      await vi.advanceTimersByTimeAsync(1000)
      await promise

      expect(sidePanel.close).toHaveBeenCalledWith({ tabId: 1 })
      expect(sidePanel.setOptions).not.toHaveBeenCalled()
    })

    it("CSP-CL-01: 正常系: close 後にアニメーションを待って無効化する", async () => {
      const promise = closeSidePanel(1)
      await vi.advanceTimersByTimeAsync(0)

      expect(sidePanel.close).toHaveBeenCalledWith({ tabId: 1 })
      expect(sidePanel.setOptions).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(1000)
      await promise

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        enabled: false,
      })
    })

    it("CSP-CL-02: 正常系: close 未提供時は待たずに setOptions で無効化する", async () => {
      sidePanel = createSidePanelMock(false)
      setSidePanel(sidePanel)

      await closeSidePanel(1)

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        enabled: false,
      })
    })

    it("CSP-CL-03: 異常系: API 非対応時は何もせず resolve する", async () => {
      setSidePanel(undefined)

      await expect(closeSidePanel(1)).resolves.toBeUndefined()
    })
  })

  describe("updateSidePanelUrl", () => {
    it("CSP-UP-01: 正常系: 中継ページ経由で URL を更新する", async () => {
      await updateSidePanelUrl({ url: "https://example.com/next", tabId: 1 })

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        path: buildRelayPath("https://example.com/next", 1),
        enabled: true,
      })
    })

    it("CSP-UP-03: 正常系: URL の直接指定が検出済みなら URL をそのまま path に指定する", async () => {
      await markDirectUrlSupported()

      await updateSidePanelUrl({ url: "https://example.com/next", tabId: 1 })

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        path: "https://example.com/next",
        enabled: true,
      })
    })

    it("CSP-UP-02: 異常系: API 非対応時は reject する", async () => {
      setSidePanel(undefined)

      await expect(
        updateSidePanelUrl({ url: "https://example.com/next", tabId: 1 }),
      ).rejects.toThrow("not supported")
    })
  })

  describe("setSidePanelUrlDirectly", () => {
    it("CSP-SD-01: 正常系: URL をそのまま path に指定し、以降は中継ページを使わない", async () => {
      await setSidePanelUrlDirectly({ url: "https://example.com", tabId: 1 })

      expect(sidePanel.setOptions).toHaveBeenCalledWith({
        tabId: 1,
        path: "https://example.com",
        enabled: true,
      })

      await openSidePanel({ url: "https://example.com/next", tabId: 2 })
      expect(sidePanel.setOptions).toHaveBeenLastCalledWith({
        tabId: 2,
        path: "https://example.com/next",
        enabled: true,
      })
    })

    it("CSP-SD-03: 異常系: setOptions が失敗したら reject する", async () => {
      sidePanel.setOptions.mockRejectedValue(new Error("setOptions failed"))

      await expect(
        setSidePanelUrlDirectly({ url: "https://example.com", tabId: 1 }),
      ).rejects.toThrow("setOptions failed")

      // The direct mode must not be remembered when setOptions fails.
      sidePanel.setOptions.mockResolvedValue(undefined)
      await openSidePanel({ url: "https://example.com/next", tabId: 2 })
      expect(sidePanel.setOptions).toHaveBeenLastCalledWith({
        tabId: 2,
        path: buildRelayPath("https://example.com/next", 2),
        enabled: true,
      })
    })

    it("CSP-SD-02: 異常系: API 非対応時は reject する", async () => {
      setSidePanel(undefined)

      await expect(
        setSidePanelUrlDirectly({ url: "https://example.com", tabId: 1 }),
      ).rejects.toThrow("not supported")
    })
  })
})
