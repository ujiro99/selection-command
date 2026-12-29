import { describe, it, expect } from "vitest"
import { BUILD_ENV_KEYS, findMissingBuildEnv } from "../buildEnv"

const fullEnv = Object.fromEntries(BUILD_ENV_KEYS.map((key) => [key, "x"]))

describe("findMissingBuildEnv", () => {
  it("returns nothing when every key is set", () => {
    expect(findMissingBuildEnv(fullEnv)).toEqual([])
  })

  it("returns every key for an empty env", () => {
    expect(findMissingBuildEnv({})).toEqual([...BUILD_ENV_KEYS])
  })

  it("treats an empty string as missing", () => {
    // GitHub Actions passes an unset secret as an empty string.
    expect(findMissingBuildEnv({ ...fullEnv, VITE_SENTRY_DSN: "" })).toEqual([
      "VITE_SENTRY_DSN",
    ])
  })

  it("keeps the order of BUILD_ENV_KEYS", () => {
    expect(
      findMissingBuildEnv({
        ...fullEnv,
        VITE_API_SECRET: undefined,
        EXTENSION_KEY: "",
      }),
    ).toEqual(["EXTENSION_KEY", "VITE_API_SECRET"])
  })

  it("ignores other variables", () => {
    expect(findMissingBuildEnv({ ...fullEnv, CWS_EXTENSION_ID: "" })).toEqual(
      [],
    )
  })
})
