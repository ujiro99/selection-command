import { isDebug } from "@/const"

/**
 * Diagnostic log for the hover card, in development builds only: it may
 * include the selected text, which must not reach the page's console in
 * production. Production behavior is measured with analytics instead.
 */
export function logHoverCard(...args: unknown[]) {
  if (!isDebug) return
  console.info("[HoverCard]", ...args)
}
