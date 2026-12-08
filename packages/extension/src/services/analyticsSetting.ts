import type { UserSettings } from "@/types"

/**
 * Whether the given settings allow sending usage data and error reports
 * (selection-command-hub#393). Settings saved before the option existed lack
 * it, which counts as allowed.
 *
 * Kept free of other imports so that light contexts (e.g. the Sentry setup
 * in content scripts) can use it without pulling in the analytics module.
 */
export const isAnalyticsAllowedIn = (
  settings: Pick<UserSettings, "analyticsEnabled"> | null | undefined,
): boolean => settings?.analyticsEnabled !== false
