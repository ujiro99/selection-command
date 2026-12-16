import { describe, it, expect, vi, afterEach } from "vitest"
import { fetchWiktionaryDefinition } from "../wiktionaryApi"

describe("fetchWiktionaryDefinition", () => {
  const fetchMock = vi.fn()
  const respond = (status: number, body?: unknown) =>
    fetchMock.mockResolvedValue({
      status,
      ok: status >= 200 && status < 300,
      json: async () => body,
    })

  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  const run = (word: string) => {
    vi.stubGlobal("fetch", fetchMock)
    return fetchWiktionaryDefinition({ word })
  }

  it("HC-WA-01: 正常系: 語義を返す", async () => {
    const data = { en: [] }
    respond(200, data)
    expect(await run(" apple ")).toEqual({ status: "found", data })
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/definition\/apple$/)
  })

  it.each([
    ["空文字", "  "],
    ["長すぎる文字列", "a".repeat(41)],
  ])("HC-WA-02: 異常系: %sは送信しない", async (_, word) => {
    const result = await run(word)
    expect(result.status).toBe("error")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("HC-WA-03: 異常系: 404 は notFound", async () => {
    respond(404)
    expect(await run("zzz")).toEqual({ status: "notFound" })
  })

  it("HC-WA-04: 異常系: 404 以外の失敗は error", async () => {
    respond(500)
    expect(await run("apple")).toMatchObject({ status: "error" })
  })

  it("HC-WA-05: 異常系: 通信の失敗（タイムアウトなど）は error", async () => {
    fetchMock.mockRejectedValue(new Error("timeout"))
    expect(await run("apple")).toMatchObject({ status: "error" })
  })

  it.each([
    ["null", null],
    ["配列", []],
    ["文字列", "html"],
  ])(
    "HC-WA-06: 異常系: オブジェクトでない応答（%s）は error",
    async (_, body) => {
      respond(200, body)
      expect(await run("apple")).toMatchObject({ status: "error" })
    },
  )
})
