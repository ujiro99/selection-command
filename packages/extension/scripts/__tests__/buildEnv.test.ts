import { describe, it, expect } from "vitest"
import { BUILD_ENV_KEYS, findMissingBuildEnv } from "../buildEnv"

const fullEnv = Object.fromEntries(BUILD_ENV_KEYS.map((key) => [key, "x"]))

describe("findMissingBuildEnv", () => {
  it("BE-01: 正常系: すべて設定済みなら何も返さない", () => {
    expect(findMissingBuildEnv(fullEnv)).toEqual([])
  })

  it("BE-02: 異常系: 空の env ではすべてのキーを返す", () => {
    expect(findMissingBuildEnv({})).toEqual([...BUILD_ENV_KEYS])
  })

  it("BE-03: 異常系: 空文字は未設定として扱う", () => {
    // GitHub Actions passes an unset secret as an empty string.
    expect(findMissingBuildEnv({ ...fullEnv, VITE_SENTRY_DSN: "" })).toEqual([
      "VITE_SENTRY_DSN",
    ])
  })

  it("BE-04: 異常系: 空白だけの値は未設定として扱う", () => {
    expect(findMissingBuildEnv({ ...fullEnv, EXTENSION_KEY: " \n" })).toEqual([
      "EXTENSION_KEY",
    ])
  })

  it("BE-05: 正常系: BUILD_ENV_KEYS の順序を保つ", () => {
    expect(
      findMissingBuildEnv({
        ...fullEnv,
        VITE_API_SECRET: undefined,
        EXTENSION_KEY: "",
      }),
    ).toEqual(["EXTENSION_KEY", "VITE_API_SECRET"])
  })

  it("BE-06: 正常系: ほかの変数は無視する", () => {
    expect(findMissingBuildEnv({ ...fullEnv, CWS_EXTENSION_ID: "" })).toEqual(
      [],
    )
  })
})
