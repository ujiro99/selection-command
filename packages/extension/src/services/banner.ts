import { HUB_URL, VERSION } from "@/const"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"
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

/**
 * Fetch the banner config, caching it in chrome.storage.local.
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
    // A failed cache write (e.g. a full storage quota) must not discard the
    // fresh config in favor of the stale cache.
    try {
      await Storage.set<BannerConfig>(LOCAL_STORAGE_KEY.BANNERS, config)
    } catch (error) {
      console.warn("Failed to cache banner config:", error)
    }
    return config
  } catch (error) {
    console.warn("Failed to fetch banner config:", error)
    const cached = await Storage.get<BannerConfig>(LOCAL_STORAGE_KEY.BANNERS)
    // Validate again: the cache may come from an older version.
    return normalizeBannerConfig(cached)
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

export const getDismissedBannerIds = async (): Promise<string[]> => {
  const ids = await Storage.get<string[]>(LOCAL_STORAGE_KEY.DISMISSED_BANNERS)
  return Array.isArray(ids) ? ids : []
}

/** Remember that the user closed the banner, so it is never shown again. */
export const dismissBanner = async (id: string): Promise<void> => {
  await Storage.update<string[]>(LOCAL_STORAGE_KEY.DISMISSED_BANNERS, (ids) => {
    const list = Array.isArray(ids) ? ids : []
    return list.includes(id) ? list : [...list, id]
  })
}

/** Load the banners to show on the options page now. */
export const loadBanners = async (uiLanguage: string) => {
  const [config, dismissed] = await Promise.all([
    fetchBannerConfig(),
    getDismissedBannerIds(),
  ])
  return selectBanners(config, {
    now: new Date(),
    version: VERSION,
    uiLanguage,
    dismissed,
  })
}
