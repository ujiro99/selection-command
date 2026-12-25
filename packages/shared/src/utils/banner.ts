// Types and validation for the banners delivered to the options page (#656).
// The data lives in packages/pages/public/data/banners.json and is fetched
// by the extension at runtime.

/**
 * Placement of the banner relative to its anchor: floating-ui notation, plus
 * "cover", which lays the banner over the anchor from its top-left corner.
 */
export const BANNER_PLACEMENTS = [
  "cover",
  "top",
  "top-start",
  "top-end",
  "right",
  "right-start",
  "right-end",
  "bottom",
  "bottom-start",
  "bottom-end",
  "left",
  "left-start",
  "left-end",
] as const
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number]

/** Language-specific part of a banner. */
export type BannerContent = {
  /**
   * Path of the image on the pages site (e.g. "/banners/foo.png"), resolved
   * against the site's base URL. Absolute URLs are rejected so that the
   * banner can only show images we host ourselves.
   */
  image: string
  /** Optional image for the dark theme, same rules as `image`. */
  imageDark?: string
  /** Link opened on click. Must be https. */
  url: string
  /** Alternative text of the image. */
  alt: string
}

export type Banner = {
  /** Unique id, used for analytics and to remember dismissal. */
  id: string
  enabled: boolean
  /** ISO 8601 date-time. The banner is hidden before this time. */
  startAt?: string
  /** ISO 8601 date-time. The banner is hidden from this time on. */
  endAt?: string
  /** CSS selector of the element the banner is positioned against. */
  anchor: string
  placement: BannerPlacement
  /** Offset in px applied after placement. */
  offset: { x: number; y: number }
  /** Width of the banner in px. */
  width: number
  /** Whether the banner has a close button. */
  dismissible: boolean
  /** Lowest extension version that shows the banner (inclusive). */
  minVersion?: string
  /** Highest extension version that shows the banner (inclusive). */
  maxVersion?: string
  /** Content per locale (e.g. "en", "ja", "pt-BR"). "en" is required. */
  content: Record<string, BannerContent>
}

export type BannerConfig = {
  banners: Banner[]
}

export const BANNER_FALLBACK_LOCALE = "en"
const DEFAULT_WIDTH = 300
const DEFAULT_PLACEMENT: BannerPlacement = "bottom"

const isObject = (v: unknown): v is Record<string, unknown> =>
  v != null && typeof v === "object" && !Array.isArray(v)

const isNonEmptyString = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v)

const isValidDate = (v: unknown): v is string =>
  typeof v === "string" && !Number.isNaN(Date.parse(v))

// Same shape as the extension version ("1.6.0").
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/

const isVersion = (v: unknown): v is string =>
  typeof v === "string" && VERSION_PATTERN.test(v)

/**
 * Whether `path` is a safe path on the pages site.
 * Only a plain absolute path made of a restricted character set is allowed:
 * no scheme, no host ("//"), no parent segments (".."), no query or hash.
 * This keeps the image on our own GitHub Pages even if the JSON is edited
 * carelessly.
 */
export const isBannerImagePath = (path: unknown): path is string => {
  if (typeof path !== "string") return false
  if (!/^\/[A-Za-z0-9._\-/]+$/.test(path)) return false
  if (path.includes("//")) return false
  return !path.split("/").some((seg) => seg === "." || seg === "..")
}

const isHttpsUrl = (v: unknown): v is string => {
  if (typeof v !== "string") return false
  try {
    return new URL(v).protocol === "https:"
  } catch {
    return false
  }
}

const normalizeContent = (raw: unknown): BannerContent | null => {
  if (!isObject(raw)) return null
  const { image, imageDark, url, alt } = raw
  if (!isBannerImagePath(image) || !isHttpsUrl(url)) return null
  if (imageDark !== undefined && !isBannerImagePath(imageDark)) return null
  return {
    image,
    ...(imageDark !== undefined ? { imageDark } : {}),
    url,
    alt: typeof alt === "string" ? alt : "",
  }
}

/**
 * Validate one banner of the remote JSON.
 * Returns null when the banner is unusable, so that a broken entry only
 * hides itself. A locale with invalid content is dropped; a banner without
 * valid "en" content is rejected as a whole.
 */
export const normalizeBanner = (raw: unknown): Banner | null => {
  if (!isObject(raw)) return null
  const { id, enabled, startAt, endAt, anchor, placement, offset, width } = raw
  const { dismissible, minVersion, maxVersion, content } = raw

  if (!isNonEmptyString(id) || !isNonEmptyString(anchor)) return null
  if (startAt !== undefined && !isValidDate(startAt)) return null
  if (endAt !== undefined && !isValidDate(endAt)) return null
  if (minVersion !== undefined && !isVersion(minVersion)) return null
  if (maxVersion !== undefined && !isVersion(maxVersion)) return null
  if (!isObject(content)) return null

  const contents: Record<string, BannerContent> = {}
  for (const [locale, value] of Object.entries(content)) {
    const normalized = normalizeContent(value)
    if (normalized) contents[locale] = normalized
  }
  if (!contents[BANNER_FALLBACK_LOCALE]) return null

  const off = isObject(offset) ? offset : {}
  return {
    id,
    enabled: enabled === true,
    ...(startAt !== undefined ? { startAt } : {}),
    ...(endAt !== undefined ? { endAt } : {}),
    anchor,
    placement: BANNER_PLACEMENTS.includes(placement as BannerPlacement)
      ? (placement as BannerPlacement)
      : DEFAULT_PLACEMENT,
    offset: {
      x: isFiniteNumber(off.x) ? off.x : 0,
      y: isFiniteNumber(off.y) ? off.y : 0,
    },
    width: isFiniteNumber(width) && width > 0 ? width : DEFAULT_WIDTH,
    dismissible: dismissible !== false,
    ...(minVersion !== undefined ? { minVersion } : {}),
    ...(maxVersion !== undefined ? { maxVersion } : {}),
    content: contents,
  }
}

/** Validate the whole remote JSON, dropping unusable banners. */
export const normalizeBannerConfig = (raw: unknown): BannerConfig => {
  if (!isObject(raw) || !Array.isArray(raw.banners)) return { banners: [] }
  const banners = raw.banners
    .map(normalizeBanner)
    .filter((b): b is Banner => b !== null)
  return { banners }
}

/**
 * Pick the content for a UI language such as "ja", "pt-BR" or "zh_CN":
 * exact match first, then the language part, then English.
 */
export const pickBannerContent = (
  banner: Banner,
  uiLanguage: string,
): BannerContent => {
  const norm = (s: string) => s.toLowerCase().replace("_", "-")
  const lang = norm(uiLanguage || BANNER_FALLBACK_LOCALE)
  const entries = Object.entries(banner.content)
  const exact = entries.find(([l]) => norm(l) === lang)
  if (exact) return exact[1]
  const base = lang.split("-")[0]
  const partial = entries.find(([l]) => norm(l).split("-")[0] === base)
  if (partial) return partial[1]
  return banner.content[BANNER_FALLBACK_LOCALE]
}
