import { HUB_URL, VERSION } from "@/const"
import { versionDiff, VersionDiff } from "@/lib/utils"
import type { Version } from "@/types"
import {
  normalizeBannerConfig,
  pickBannerContent,
  type Banner,
  type BannerConfig,
  type BannerContent,
} from "@shared"

/** External endpoint serving the banner config (#656). */
export const BANNERS_URL = `${HUB_URL}/data/banners.json`

/**
 * localStorage keys of the last fetched config and the ids the user closed.
 * Banners are only used on the options page, and localStorage is synchronous:
 * a cached banner can be part of the first paint.
 */
export const BANNERS_CACHE_KEY = "selectionCommand.banners"
export const DISMISSED_BANNERS_KEY = "selectionCommand.dismissedBanners"

const readLocal = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null")
  } catch {
    return null
  }
}

const writeLocal = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn(`Failed to save ${key}:`, error)
  }
}

/**
 * Hard timeout for the config fetch. Banners are optional, so a slow hub
 * must not keep the options page busy; the last cached config is used.
 */
const FETCH_TIMEOUT_MS = 3000

/** A banner ready to render: the content for the UI language is resolved. */
export type ResolvedBanner = Omit<
  Banner,
  "enabled" | "startAt" | "endAt" | "minVersion" | "maxVersion" | "content"
> &
  BannerContent

/**
 * Resolve an image path of the config to a URL on the pages site.
 * The path was already restricted by isBannerImagePath(); the origin and
 * prefix are checked again here so that only HUB_URL can ever be loaded.
 */
export const resolveImageUrl = (path: string): string | null => {
  try {
    const base = new URL(HUB_URL)
    const url = new URL(`${HUB_URL}${path}`)
    const prefix = base.pathname.replace(/\/$/, "") + "/"
    if (url.origin !== base.origin || !url.pathname.startsWith(prefix)) {
      return null
    }
    return url.href
  } catch {
    return null
  }
}

/** The last fetched config, validated: it may come from an older version. */
const getCachedBannerConfig = (): BannerConfig =>
  normalizeBannerConfig(readLocal(BANNERS_CACHE_KEY))

/**
 * Fetch the banner config and cache it.
 * Fetched on every call (no TTL) so that a banner can be published or taken
 * down right away; on failure the last cached config is returned.
 */
export const fetchBannerConfig = async (): Promise<BannerConfig> => {
  try {
    const res = await fetch(BANNERS_URL, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-cache",
    })
    if (!res.ok) {
      throw new Error(
        `Failed to fetch banners from ${BANNERS_URL}: HTTP ${res.status}`,
      )
    }
    const config = normalizeBannerConfig(await res.json())
    writeLocal(BANNERS_CACHE_KEY, config)
    return config
  } catch (error) {
    console.warn("Failed to fetch banner config:", error)
    return getCachedBannerConfig()
  }
}

type SelectOptions = {
  now: Date
  version: string
  uiLanguage: string
  dismissed: string[]
}

/** Whether the banner should be shown under the given conditions. */
export const isBannerActive = (
  banner: Banner,
  { now, version, dismissed }: Omit<SelectOptions, "uiLanguage">,
): boolean => {
  if (!banner.enabled) return false
  if (dismissed.includes(banner.id)) return false
  const time = now.getTime()
  if (banner.startAt && time < Date.parse(banner.startAt)) return false
  if (banner.endAt && time >= Date.parse(banner.endAt)) return false
  // Both are x.y.z here: normalizeBanner() drops any other version string.
  const compare = (bound: string) =>
    versionDiff(version as Version, bound as Version)
  if (banner.minVersion && compare(banner.minVersion) === VersionDiff.Old) {
    return false
  }
  if (banner.maxVersion && compare(banner.maxVersion) === VersionDiff.New) {
    return false
  }
  return true
}

/** Pick the banners to show and resolve their content and image URLs. */
export const selectBanners = (
  config: BannerConfig,
  options: SelectOptions,
): ResolvedBanner[] =>
  config.banners.flatMap((banner) => {
    if (!isBannerActive(banner, options)) return []
    const content = pickBannerContent(banner, options.uiLanguage)
    const image = resolveImageUrl(content.image)
    if (!image) return []
    const imageDark = content.imageDark
      ? resolveImageUrl(content.imageDark)
      : null
    // Listing the fields keeps the type check: a new required field of
    // ResolvedBanner fails to compile until it is copied here.
    const { id, anchor, placement, offset, width, dismissible } = banner
    return [
      {
        id,
        anchor,
        placement,
        offset,
        width,
        dismissible,
        url: content.url,
        alt: content.alt,
        image,
        ...(imageDark ? { imageDark } : {}),
      },
    ]
  })

const getDismissedBannerIds = (): string[] => {
  const ids = readLocal(DISMISSED_BANNERS_KEY)
  return Array.isArray(ids) ? ids : []
}

/** Remember that the user closed the banner, so it is never shown again. */
export const dismissBanner = (id: string) => {
  const ids = getDismissedBannerIds()
  if (!ids.includes(id)) writeLocal(DISMISSED_BANNERS_KEY, [...ids, id])
}

const selectCurrentBanners = (config: BannerConfig, uiLanguage: string) =>
  selectBanners(config, {
    now: new Date(),
    version: VERSION,
    uiLanguage,
    dismissed: getDismissedBannerIds(),
  })

/** The banners to show right away, from the last fetched config. */
export const getCachedBanners = (uiLanguage: string): ResolvedBanner[] =>
  selectCurrentBanners(getCachedBannerConfig(), uiLanguage)

/** Load the banners to show on the options page now. */
export const loadBanners = async (
  uiLanguage: string,
): Promise<ResolvedBanner[]> =>
  selectCurrentBanners(await fetchBannerConfig(), uiLanguage)
