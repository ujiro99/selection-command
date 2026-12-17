import { beforeEach, describe, expect, it, vi } from "vitest"
import { isRemovedFromOutside, restoreRemovedSyncData } from "../syncRestore"

describe("syncRestore", () => {
  beforeEach(() => {
    vi.mocked(chrome.storage.sync.set).mockClear()
  })

  describe("isRemovedFromOutside", () => {
    it("SR-01: ユーザー設定のキーが消えたら外部からの削除とみなす", () => {
      expect(isRemovedFromOutside({ "0": { oldValue: { a: 1 } } })).toBe(true)
    })

    it("SR-02: ユーザー設定の更新は削除とみなさない", () => {
      expect(
        isRemovedFromOutside({
          "0": { oldValue: { a: 1 }, newValue: { a: 2 } },
        }),
      ).toBe(false)
    })

    it("SR-03: ユーザー設定の新規保存は削除とみなさない", () => {
      expect(isRemovedFromOutside({ "0": { newValue: { a: 1 } } })).toBe(false)
    })

    it.each([
      ["利用状況", "3"],
      ["ショートカット", "4"],
      ["コマンドのメタデータ", "5"],
      ["プライバシー設定", "6"],
    ])(
      "SR-01-b: ユーザー設定がなくても、%sのキーが消えたら外部からの削除とみなす",
      (_, key) => {
        expect(isRemovedFromOutside({ [key]: { oldValue: { a: 1 } } })).toBe(
          true,
        )
      },
    )

    it("SR-04: コマンドだけの削除（余りのコマンドの削除）は外部からの削除とみなさない", () => {
      expect(
        isRemovedFromOutside({
          "cmd-3": { oldValue: { id: "c3" } },
          "cmd-4": { oldValue: { id: "c4" } },
        }),
      ).toBe(false)
    })
  })

  describe("restoreRemovedSyncData", () => {
    it("SR-05: 外部から消えたキーを、消える前の値で書き戻す", async () => {
      const count = await restoreRemovedSyncData({
        "0": { oldValue: { theme: "dark" } },
        "4": { oldValue: { shortcuts: [] } },
        "5": { oldValue: { count: 2 } },
        "cmd-0": { oldValue: { id: "c0" } },
        "cmd-1": { oldValue: { id: "c1" } },
      })

      expect(count).toBe(5)
      expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1)
      expect(chrome.storage.sync.set).toHaveBeenCalledWith({
        "0": { theme: "dark" },
        "4": { shortcuts: [] },
        "5": { count: 2 },
        "cmd-0": { id: "c0" },
        "cmd-1": { id: "c1" },
      })
    })

    it("SR-06: 同じ変更に含まれる更新や新規保存は書き戻さない", async () => {
      await restoreRemovedSyncData({
        "0": { oldValue: { theme: "dark" } },
        "3": { oldValue: { count: 1 }, newValue: { count: 2 } },
        "cmd-0": { newValue: { id: "c0" } },
      })

      expect(chrome.storage.sync.set).toHaveBeenCalledWith({
        "0": { theme: "dark" },
      })
    })

    it("SR-07: 外部からの削除でなければ何もしない", async () => {
      const count = await restoreRemovedSyncData({
        "cmd-3": { oldValue: { id: "c3" } },
      })

      expect(count).toBe(0)
      expect(chrome.storage.sync.set).not.toHaveBeenCalled()
    })

    it("SR-08: 書き戻しに失敗したら例外を伝える", async () => {
      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(
        new Error("QUOTA_BYTES"),
      )

      await expect(
        restoreRemovedSyncData({ "0": { oldValue: { theme: "dark" } } }),
      ).rejects.toThrow("QUOTA_BYTES")
    })
  })
})
