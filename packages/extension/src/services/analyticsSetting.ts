import type { PrivacySettings } from "@/types"

/*
 * The user's choices on sending data (selection-command-hub#393), saved
 * under STORAGE_KEY.PRIVACY.
 *
 * Kept free of other imports so that light contexts (e.g. the Sentry setup
 * in content scripts) can use these checks without pulling in the analytics
 * module.
 */

export type PrivacySettingKey = keyof PrivacySettings

/** The keys of the choices, in display order. */
export const PRIVACY_SETTING_KEYS = [
  "analyticsEnabled",
  "commandCountEnabled",
  "errorReportEnabled",
] as const satisfies readonly PrivacySettingKey[]

/** Every choice is allowed until the user turns it off. */
export const DEFAULT_PRIVACY_SETTINGS: Required<PrivacySettings> = {
  analyticsEnabled: true,
  commandCountEnabled: true,
  errorReportEnabled: true,
}

type MaybeSettings = PrivacySettings | null | undefined

/**
 * Whether the given settings allow the given choice. A choice not saved yet
 * counts as allowed.
 */
export const isAllowedIn = (
  settings: MaybeSettings,
  key: PrivacySettingKey,
): boolean => settings?.[key] !== false

/**
 * Whether the given settings allow sending usage data (Google Analytics
 * events other than command executions) and the install ID on the uninstall
 * URL.
 */
export const isAnalyticsAllowedIn = (settings: MaybeSettings): boolean =>
  isAllowedIn(settings, "analyticsEnabled")

/** Whether the given settings allow sending error reports to Sentry. */
export const isErrorReportAllowedIn = (settings: MaybeSettings): boolean =>
  isAllowedIn(settings, "errorReportEnabled")

/**
 * Whether the given settings allow sending command executions, which the
 * Selection Command Hub counts per command.
 */
export const isCommandCountAllowedIn = (settings: MaybeSettings): boolean =>
  isAllowedIn(settings, "commandCountEnabled")
