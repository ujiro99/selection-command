/**
 * Minimum long press duration (ms) for the link command.
 * Shorter holds leave almost no time to show the indicator.
 */
export const LINK_HOLD_DURATION_MIN = 100

/**
 * Maximum long press duration (ms) for the link command.
 */
export const LINK_HOLD_DURATION_MAX = 500

/**
 * Returns whether a link command hold duration may be saved.
 *
 * Values below the minimum are rejected only when the user changed them.
 * An existing value saved before the minimum was raised is kept as is,
 * so that editing other settings does not overwrite it.
 */
export function isLinkHoldDurationSavable(
  next: number | undefined,
  stored: number | undefined,
): boolean {
  if (next == null || Number.isNaN(next)) return true
  if (next === stored) return true
  return next >= LINK_HOLD_DURATION_MIN
}
