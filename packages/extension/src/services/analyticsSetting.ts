import type { UserSettings } from "@/types"

/**
 * Settings keys of the user's choices on sending data
 * (selection-command-hub#393). They are the user's own consent, not part of
 * a shareable configuration, so import, export and reset keep them as they
 * are.
 */
export const PRIVACY_SETTING_KEYS = [
  "analyticsEnabled",
  "errorReportEnabled",
  "commandCountEnabled",
] as const

export type PrivacySettingKey = (typeof PRIVACY_SETTING_KEYS)[number]

export type PrivacySettings = Pick<UserSettings, PrivacySettingKey>

type MaybeSettings = Partial<PrivacySettings> | null | undefined

/**
 * Pick the privacy choices that are set in the given settings. Missing keys
 * are left out, so spreading the result never overwrites a value with
 * undefined.
 */
export const pickPrivacySettings = (
  settings: MaybeSettings,
): Partial<PrivacySettings> => {
  const picked: Partial<PrivacySettings> = {}
  for (const key of PRIVACY_SETTING_KEYS) {
    const value = settings?.[key]
    if (value !== undefined) picked[key] = value
  }
  return picked
}

/**
 * Remove the privacy choices from the given settings object in place.
 */
export const omitPrivacySettings = (settings: Partial<PrivacySettings>) => {
  for (const key of PRIVACY_SETTING_KEYS) {
    delete settings[key]
  }
}

// Each choice missing from settings saved before it existed counts as
// allowed.

/**
 * Whether the given settings allow sending usage data (Google Analytics
 * events other than command executions) and the install ID on the uninstall
 * URL.
 *
 * Kept free of other imports so that light contexts (e.g. the Sentry setup
 * in content scripts) can use these checks without pulling in the analytics
 * module.
 */
export const isAnalyticsAllowedIn = (settings: MaybeSettings): boolean =>
  settings?.analyticsEnabled !== false

/** Whether the given settings allow sending error reports to Sentry. */
export const isErrorReportAllowedIn = (settings: MaybeSettings): boolean =>
  settings?.errorReportEnabled !== false

/**
 * Whether the given settings allow sending command executions, which the
 * Selection Command Hub counts per command.
 */
export const isCommandCountAllowedIn = (settings: MaybeSettings): boolean =>
  settings?.commandCountEnabled !== false
