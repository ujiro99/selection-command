import { NEW_HUB_URL, isDebug, isE2E } from "@/const"

const hubOrigin = new URL(NEW_HUB_URL).origin

/**
 * Origins of the Hub's Cloudflare branch previews, e.g.
 * https://feat-foo-selection-command-hub.siro-cola.workers.dev
 */
const PREVIEW_ORIGIN_PATTERN =
  /^https:\/\/[a-z0-9-]+-selection-command-hub\.siro-cola\.workers\.dev$/

/**
 * Whether a message sender is the Hub this build is connected to.
 *
 * Development and e2e builds also trust branch previews. Production builds must
 * not, because the Hub can edit and delete commands and set the session. Keep
 * this in sync with `externally_connectable` in vite.config.ts.
 */
export function isHubOrigin(origin: string | undefined): boolean {
  if (!origin) return false
  if (origin === hubOrigin) return true
  return (isDebug || isE2E) && PREVIEW_ORIGIN_PATTERN.test(origin)
}
