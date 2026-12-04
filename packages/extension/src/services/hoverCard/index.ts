import { translateProvider } from "./providers/translate"
import { dictionaryProvider } from "./providers/dictionary"
import { runWithFallback } from "./runWithFallback"
import { logHoverCard } from "./log"
import type { HoverCardProviderId } from "@/types"
import type { HoverCardContext, HoverCardProvider } from "./types"

export { HoverCardError } from "./types"
export type { HoverCardContext, HoverCardErrorKind } from "./types"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const providers: Record<HoverCardProviderId, HoverCardProvider<any, any>> = {
  translate: translateProvider,
}

export function getHoverCardProvider(id: HoverCardProviderId) {
  return providers[id]
}

/**
 * Providers that a command's provider delegates to, tried in order.
 * The first one that matches the selection is used instead.
 */
const delegates: Partial<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Record<HoverCardProviderId, HoverCardProvider<any, any>[]>
> = {
  // A single word is looked up in a dictionary instead of being translated.
  // TODO: Make this a command option (wordLookup).
  translate: [dictionaryProvider],
}

/** The provider and its input for the selection, or null if none applies. */
export function resolveHoverCardProvider(
  id: HoverCardProviderId,
  selectionText: string,
  ctx: HoverCardContext,
) {
  for (const provider of [...(delegates[id] ?? []), providers[id]]) {
    const input = provider.match(selectionText, ctx)
    if (input != null) return { provider, input }
  }
  return null
}

// Results are cached for the page lifetime so that re-hovering is instant.
const MAX_CACHE_ENTRIES = 50
const cache = new Map<string, React.ReactNode>()

function remember(key: string, node: React.ReactNode) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, node)
}

/**
 * Produce the hover card content for the selection.
 * Returns null when the provider does not apply to the selection.
 * Throws HoverCardError when no backend could produce a result.
 */
export async function loadHoverCard(
  providerId: HoverCardProviderId,
  selectionText: string,
  opts: { signal: AbortSignal; ctx: HoverCardContext },
): Promise<React.ReactNode | null> {
  const resolved = resolveHoverCardProvider(providerId, selectionText, opts.ctx)
  if (resolved == null) return null
  const { provider, input } = resolved
  logHoverCard("provider:", provider.id)

  const key = `${provider.id}:${provider.cacheKey(input, opts.ctx)}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached

  try {
    const { output, backendId, attempts } = await runWithFallback(
      provider.backends,
      input,
      opts,
    )
    logHoverCard("attempts:", attempts)
    const node = provider.render(output, { backendId })
    remember(key, node)
    return node
  } catch (e) {
    logHoverCard("failed:", e, (e as { attempts?: unknown }).attempts)
    throw e
  }
}
