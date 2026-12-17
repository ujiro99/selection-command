import { HUB_URL, VERSION } from "@/const"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"
import { versionDiff, VersionDiff } from "@/lib/utils"
import type { Version } from "@/types"
import {
  normalizeBannerConfig,
  pickBannerContent,
  type Banner,
  type BannerConfig,
  type BannerPlacement,
} from "@shared"

/** External endpoint serving the banner config (#656). */
export const BANNERS_URL = `${HUB_URL}/data/banners.json`

/**
 * Hard timeout for the config fetch. Banners are optional, so a slow hub
 * must not keep the options page busy; the last cached config is used.
 */
const FETCH_TIMEOUT_MS = 3000

/** A banner ready to render: the content for the UI language is resolved. */
export type ResolvedBanner = {
  id: string
  anchor: string
  placement: BannerPlacement
  offset: { x: number; y: number }
  width: number
  dismissible: boolean
  image: string
  imageDark?: string
  url: string
  alt: string
}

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
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(BANNERS_URL, {
      signal: controller.signal,
      cache: "no-cache",
    })
    if (!res.ok) {
      throw new Error(
        `Failed to fetch banners from ${BANNERS_URL}: HTTP ${res.status}`,
      )
    }
    const config = normalizeBannerConfig(await res.json())
    await Storage.set<BannerConfig>(LOCAL_STORAGE_KEY.BANNERS, config)
    return config
  } catch (error) {
    console.warn("Failed to fetch banner config:", error)
    const cached = await Storage.get<BannerConfig>(LOCAL_STORAGE_KEY.BANNERS)
    // Validate again: the cache may come from an older version.
    return normalizeBannerConfig(cached)
  } finally {
    clearTimeout(timer)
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
  if (
    banner.minVersion &&
    versionDiff(version as Version, banner.minVersion as Version) ===
      VersionDiff.Old
  ) {
    return false
  }
  if (
    banner.maxVersion &&
    versionDiff(version as Version, banner.maxVersion as Version) ===
      VersionDiff.New
  ) {
    return false
  }
  return true
}

/** Pick the banners to show and resolve their content and image URLs. */
export const selectBanners = (
  config: BannerConfig,
  options: SelectOptions,
): ResolvedBanner[] => {
  const result: ResolvedBanner[] = []
  for (const banner of config.banners) {
    if (!isBannerActive(banner, options)) continue
    const content = pickBannerContent(banner, options.uiLanguage)
    const image = resolveImageUrl(content.image)
    if (!image) continue
    const imageDark = content.imageDark
      ? resolveImageUrl(content.imageDark)
      : null
    result.push({
      id: banner.id,
      anchor: banner.anchor,
      placement: banner.placement,
      offset: banner.offset,
      width: banner.width,
      dismissible: banner.dismissible,
      image,
      ...(imageDark ? { imageDark } : {}),
      url: content.url,
      alt: content.alt,
    })
  }
  return result
}

export const getDismissedBannerIds = async (): Promise<string[]> => {
  const ids = await Storage.get<string[]>(LOCAL_STORAGE_KEY.DISMISSED_BANNERS)
  return Array.isArray(ids) ? ids : []
}

/** Remember that the user closed the banner, so it is never shown again. */
export const dismissBanner = async (id: string): Promise<void> => {
  const ids = await getDismissedBannerIds()
  if (ids.includes(id)) return
  await Storage.set<string[]>(LOCAL_STORAGE_KEY.DISMISSED_BANNERS, [...ids, id])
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
