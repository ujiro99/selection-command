import { describe, it, expect } from "vitest"
import {
  isErrorReportAllowedIn,
  isCommandCountAllowedIn,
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
