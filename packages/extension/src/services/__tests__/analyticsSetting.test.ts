import { describe, it, expect } from "vitest"
import {
  isErrorReportAllowedIn,
  isCommandCountAllowedIn,
  pickPrivacySettings,
  omitPrivacySettings,
} from "../analyticsSetting"

describe("isErrorReportAllowedIn", () => {
  it.each([
    [{ errorReportEnabled: true }, true],
    [{ errorReportEnabled: false }, false],
    // Other choices do not affect it.
    [{ analyticsEnabled: false, commandCountEnabled: false }, true],
    // Settings saved before the option existed lack it.
    [{}, true],
    [undefined, true],
    [null, true],
  ])("returns the allowed state for %o", (settings, expected) => {
    expect(isErrorReportAllowedIn(settings)).toBe(expected)
  })
})

describe("isCommandCountAllowedIn", () => {
  it.each([
    [{ commandCountEnabled: true }, true],
    [{ commandCountEnabled: false }, false],
    [{ analyticsEnabled: false, errorReportEnabled: false }, true],
    [{}, true],
    [undefined, true],
    [null, true],
  ])("returns the allowed state for %o", (settings, expected) => {
    expect(isCommandCountAllowedIn(settings)).toBe(expected)
  })
})

describe("pickPrivacySettings", () => {
  it("picks only the choices that are set", () => {
    const settings = {
      analyticsEnabled: false,
      commandCountEnabled: true,
      folders: [],
    } as any
    expect(pickPrivacySettings(settings)).toEqual({
      analyticsEnabled: false,
      commandCountEnabled: true,
    })
  })

  it.each([undefined, null, {}])("returns an empty object for %o", (s) => {
    expect(pickPrivacySettings(s)).toEqual({})
  })
})

describe("omitPrivacySettings", () => {
  it("removes every choice and keeps the rest", () => {
    const settings = {
      analyticsEnabled: false,
      errorReportEnabled: false,
      commandCountEnabled: false,
      folders: [],
    } as any
    omitPrivacySettings(settings)
    expect(settings).toEqual({ folders: [] })
  })
})
