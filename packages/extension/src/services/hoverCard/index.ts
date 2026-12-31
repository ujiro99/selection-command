import { translateProvider } from "./providers/translate"
import { dictionaryProvider } from "./providers/dictionary"
import { currencyProvider } from "./providers/currency"
import { textStyleProvider } from "./providers/textStyle"
import { runWithFallback } from "./runWithFallback"
import { isKnownHoverCardProvider } from "./providerIds"
import { logHoverCard } from "./log"
import { reportHoverCardResult } from "./analytics"
import { getUILanguage } from "@/services/i18n"
import { HOVER_CARD_SYSTEM_LANGUAGE } from "./language"
import type { HoverCardOption, HoverCardProviderId } from "@/types"
import {
  HoverCardError,
  type HoverCardAttempt,
  type HoverCardContext,
  type HoverCardMessages,
  type HoverCardProvider,
} from "./types"

export { HoverCardError } from "./types"
export type {
  HoverCardContext,
  HoverCardErrorKind,
  HoverCardMessages,
} from "./types"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const providers: Record<HoverCardProviderId, HoverCardProvider<any, any>> = {
  translate: translateProvider,
  currency: currencyProvider,
  textStyle: textStyleProvider,
}

/**
 * Providers that a command's provider delegates to, tried in order.
 * The first one that matches the selection is used instead.
 */
const delegates: Partial<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Record<HoverCardProviderId, HoverCardProvider<any, any>[]>
> = {
  // A single word is looked up in a dictionary instead of being translated,
  // when the command turns it on (wordLookup). It sends the word to
  // Wiktionary, so it is off unless the user turned it on.
  translate: [dictionaryProvider],
}

/** Message keys of the command's provider; none for an unknown one. */
export function hoverCardMessages(
  id: HoverCardProviderId | undefined,
): HoverCardMessages {
  return (isKnownHoverCardProvider(id) && providers[id].messages) || {}
}

/** Language to translate into: the command's setting or the UI language. */
export function resolveTargetLanguage(option: HoverCardOption): string {
  const lang = option.targetLanguage
  return lang && lang !== HOVER_CARD_SYSTEM_LANGUAGE ? lang : getUILanguage()
}

/** The provider and its input for the selection, or null if none applies. */
function resolveHoverCardProvider(
  option: HoverCardOption,
  selectionText: string,
  ctx: HoverCardContext,
) {
  const id = option.provider
  const delegated = option.wordLookup === true ? (delegates[id] ?? []) : []
  // A provider of a newer version, e.g. from synced settings, is skipped.
  const own = isKnownHoverCardProvider(id) ? [providers[id]] : []
  for (const provider of [...delegated, ...own]) {
    const input = provider.match(selectionText, ctx)
    if (input != null) return { provider, input }
  }
  return null
}

/**
 * Whether to suggest turning on the dictionary: it is off, and the
 * selection is a single word that it would look up.
 */
export function suggestsWordLookup(
  option: HoverCardOption,
  selectionText: string,
  ctx: HoverCardContext,
): boolean {
  if (option.wordLookup === true) return false
  return (delegates[option.provider] ?? []).some(
    (p) => p.match(selectionText, ctx) != null,
  )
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
  option: HoverCardOption,
  selectionText: string,
  opts: {
    signal: AbortSignal
    ctx: HoverCardContext
    /** The content so far, while the rest is loading. */
    onPartial?: (node: React.ReactNode) => void
  },
): Promise<React.ReactNode | null> {
  const resolved = resolveHoverCardProvider(option, selectionText, opts.ctx)
  if (resolved == null) return null
  const { provider, input } = resolved
  logHoverCard("provider:", provider.id)

  const inputKey = provider.cacheKey(input, opts.ctx)
  const key = inputKey == null ? null : `${provider.id}:${inputKey}`
  const cached = key == null ? undefined : cache.get(key)
  if (cached !== undefined) return cached

  // Measure the load: the time, and whether a model was downloaded.
  const started = performance.now()
  let downloaded = false
  const ctx: HoverCardContext = {
    ...opts.ctx,
    onProgress: (fraction) => {
      downloaded = true
      opts.ctx.onProgress?.(fraction)
    },
  }
  const report = { provider: provider.id }
  const { onPartial } = opts

  try {
    const { output, backendId, attempts } = await runWithFallback(
      provider.backends,
      input,
      {
        signal: opts.signal,
        ctx,
        ...(onPartial && {
          onPartial: (partial, id) =>
            onPartial(provider.render(partial, { backendId: id })),
        }),
      },
    )
    logHoverCard("attempts:", attempts)
    reportHoverCardResult({
      ...report,
      backendId,
      result: "success",
      attempts,
      downloaded,
      elapsedMs: performance.now() - started,
    })
    const node = provider.render(output, { backendId })
    if (key != null && (provider.isCacheable?.(output) ?? true)) {
      remember(key, node)
    }
    return node
  } catch (e) {
    const attempts = (e as { attempts?: HoverCardAttempt[] }).attempts
    logHoverCard("failed:", e, attempts)
    // A cancelled load is not an outcome: the selection or hover changed.
    if (e instanceof HoverCardError) {
      reportHoverCardResult({
        ...report,
        result: e.kind,
        attempts: attempts ?? [],
        downloaded,
        elapsedMs: performance.now() - started,
      })
    }
    throw e
  }
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  resolveHoverCardProvider,
}
