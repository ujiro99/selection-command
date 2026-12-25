import { describe, it, expect, vi, beforeEach } from "vitest"
import { VERSION } from "@/const"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"
import { setupStorageMocks } from "@/test/setup"
import {
  SAVED_ANSWERS_LIMIT,
  iconColorQueryKey,
  loadIconColorAnswers,
  saveIconColorAnswers,
} from "../answerStore"

const KEY = LOCAL_STORAGE_KEY.ICON_COLOR_ANSWERS
const a = { url: "https://a.example.com/i.png", targetUrl: "https://a.com/" }
const b = { url: "https://b.example.com/i.png" }

describe("answerStore", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    setupStorageMocks("realistic")
  })

  it("ICA-01: 正常系: 保存した判定結果を読み出せる", async () => {
    await saveIconColorAnswers([a, b], [true, false])

    expect(await loadIconColorAnswers()).toEqual({
      [iconColorQueryKey(a)]: true,
      [iconColorQueryKey(b)]: false,
    })
  })

  it("ICA-02: 正常系: 同時に保存しても互いの結果を上書きしない", async () => {
    await Promise.all([
      saveIconColorAnswers([a], [true]),
      saveIconColorAnswers([b], [false]),
    ])

    expect(Object.keys(await loadIconColorAnswers())).toHaveLength(2)
  })

  it("ICA-03: 正常系: 別バージョンで保存した結果は使わず、次の保存で破棄する", async () => {
    await Storage.set(KEY, {
      version: `${VERSION}-old`,
      answers: { [iconColorQueryKey(a)]: true },
    })

    expect(await loadIconColorAnswers()).toEqual({})

    await saveIconColorAnswers([b], [false])
    expect(await Storage.get(KEY)).toEqual({
      version: VERSION,
      answers: { [iconColorQueryKey(b)]: false },
    })
  })

  it("ICA-04: 正常系: アイコンなしと data URL は保存しない", async () => {
    await saveIconColorAnswers(
      [{}, { url: "" }, { url: "data:image/png;base64,AAAA" }],
      [false, false, false],
    )

    expect(await Storage.get(KEY)).toBeNull()
  })

  it("ICA-05: 正常系: 保存済みと同じ結果なら書き込まない", async () => {
    await saveIconColorAnswers([a], [true])
    const set = vi.spyOn(Storage, "set")

    await saveIconColorAnswers([a], [true])

    expect(set).not.toHaveBeenCalled()
  })

  it("ICA-06: 境界値: 上限を超えたら新しい結果だけを残す", async () => {
    const full = Array.from({ length: SAVED_ANSWERS_LIMIT }, (_, i) => ({
      url: `https://example.com/${i}.png`,
    }))
    await saveIconColorAnswers(
      full,
      full.map(() => false),
    )
    expect(Object.keys(await loadIconColorAnswers())).toHaveLength(
      SAVED_ANSWERS_LIMIT,
    )

    await saveIconColorAnswers([a], [true])

    expect(await loadIconColorAnswers()).toEqual({
      [iconColorQueryKey(a)]: true,
    })
  })

  it("ICA-07: 異常系: 保存に失敗しても、その後の保存は続けられる", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.spyOn(Storage, "set").mockRejectedValueOnce(new Error("quota"))

    await saveIconColorAnswers([a], [true])
    await saveIconColorAnswers([b], [false])

    expect(await loadIconColorAnswers()).toEqual({
      [iconColorQueryKey(b)]: false,
    })
  })
})
