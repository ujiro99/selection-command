import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const HUB_ORIGIN = "https://selection-command-hub.siro-cola.workers.dev"
const PREVIEW_ORIGIN =
  "https://feat-foo-selection-command-hub.siro-cola.workers.dev"

/** Loads the module as it behaves in a build of the given mode. */
async function loadIsHubOrigin(mode: string) {
  vi.stubEnv("MODE", mode)
  vi.stubEnv("VITE_NEW_HUB_URL", HUB_ORIGIN)
  return (await import("@/services/hub/hubOrigin")).isHubOrigin
}

beforeEach(() => {
  vi.resetModules()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("isHubOrigin", () => {
  it.each(["production", "e2e", "development"])(
    "HO-01: accepts only the configured Hub among other origins in %s",
    async (mode) => {
      const isHubOrigin = await loadIsHubOrigin(mode)
      expect(isHubOrigin(HUB_ORIGIN)).toBe(true)
      expect(isHubOrigin("https://evil.example.com")).toBe(false)
      expect(isHubOrigin(undefined)).toBe(false)
    },
  )

  it.each(["e2e", "development"])(
    "HO-02: accepts branch previews in %s",
    async (mode) => {
      const isHubOrigin = await loadIsHubOrigin(mode)
      expect(isHubOrigin(PREVIEW_ORIGIN)).toBe(true)
    },
  )

  it("HO-03: rejects branch previews in production", async () => {
    const isHubOrigin = await loadIsHubOrigin("production")
    expect(isHubOrigin(PREVIEW_ORIGIN)).toBe(false)
  })

  it.each([
    "http://feat-foo-selection-command-hub.siro-cola.workers.dev",
    "https://other-worker.siro-cola.workers.dev",
    "https://feat-foo-selection-command-hub.someone-else.workers.dev",
    "https://feat-foo-selection-command-hub.siro-cola.workers.dev.evil.com",
    "https://evil.com.feat-selection-command-hub.siro-cola.workers.dev",
  ])("HO-04: rejects the lookalike origin %s", async (origin) => {
    const isHubOrigin = await loadIsHubOrigin("e2e")
    expect(isHubOrigin(origin)).toBe(false)
  })
})
