import {
  getInfo as getNotoSansJpInfo,
  loadVariableFont as loadNotoSansJp,
} from "@remotion/google-fonts/NotoSansJP"
import {
  getInfo as getNotoSansScInfo,
  loadVariableFont as loadNotoSansSc,
} from "@remotion/google-fonts/NotoSansSC"
import {
  getInfo as getNotoColorEmojiInfo,
  loadFont as loadNotoColorEmoji,
} from "@remotion/google-fonts/NotoColorEmoji"
import { uiFontReady } from "../theme"
import type { Locale } from "./locales"
import { EMOJI_START, subsetsForText } from "./unicodeRange"

type Loader = {
  unicodeRanges: Record<string, string>
  /** First code point the font draws (see subsetsForText()). */
  start?: number
  load: (subsets: string[]) => { waitUntilDone: () => Promise<void> }
}

/*
 * The subset names are typed as literal unions by @remotion/google-fonts;
 * we compute them at runtime from the same metadata, hence the casts.
 */

/**
 * Color emoji, e.g. "⚡" in a tagline. DM Sans has no emoji, and the system
 * or CJK fonts draw some of them in monochrome.
 */
const EMOJI: Loader = {
  unicodeRanges: getNotoColorEmojiInfo().unicodeRanges,
  start: EMOJI_START,
  load: (subsets) =>
    loadNotoColorEmoji("normal", {
      subsets: subsets as NonNullable<
        Parameters<typeof loadNotoColorEmoji>[1]
      >["subsets"],
      ignoreTooManyRequestsWarning: true,
    }),
}

/** Family name of the emoji font, for the font stack. */
export const emojiFontFamily = getNotoColorEmojiInfo().fontFamily

const LOADERS: Partial<Record<Locale, Loader>> = {
  ja: {
    unicodeRanges: getNotoSansJpInfo().unicodeRanges,
    load: (subsets) =>
      loadNotoSansJp("normal", {
        subsets: subsets as Parameters<typeof loadNotoSansJp>[1]["subsets"],
        ignoreTooManyRequestsWarning: true,
      }),
  },
  zh: {
    unicodeRanges: getNotoSansScInfo().unicodeRanges,
    load: (subsets) =>
      loadNotoSansSc("normal", {
        subsets: subsets as Parameters<typeof loadNotoSansSc>[1]["subsets"],
        ignoreTooManyRequestsWarning: true,
      }),
  },
}

/** Per locale: resolves when the UI font and its CJK / emoji chunks are loaded. */
const readyByLocale: Partial<Record<Locale, Promise<void>>> = {}
/** Per locale and font: chunk subsets requested so far. */
const loadedSubsets = new Map<string, Set<string>>()

/**
 * Resolves when the fonts used for `locale` are loaded. The promise is the
 * same until loadLocaleFonts() loads more chunks for the locale.
 */
export function localeFontReady(locale: Locale): Promise<void> {
  return readyByLocale[locale] ?? uiFontReady
}

/**
 * Load the CJK and emoji font chunks needed to draw the given copy. Call at
 * module level with every localized string of a video (all locales at once
 * is fine: only chunks containing the characters are fetched), or while
 * rendering for text that comes from props (calling again only fetches
 * chunks that are new).
 */
export function loadLocaleFonts(
  textByLocale: Partial<Record<Locale, string>>,
): void {
  for (const [key, text] of Object.entries(textByLocale)) {
    const locale = key as Locale
    if (!text) continue
    const cjk = LOADERS[locale]
    const loaders = { emoji: EMOJI, ...(cjk && { cjk }) }
    const done: Promise<void>[] = []
    for (const [name, loader] of Object.entries(loaders)) {
      // Only chunks not loaded yet, so that calling this again (e.g. on
      // every render) keeps the same readiness promise. Tracked per locale:
      // the readiness promise is per locale, and loading a chunk that
      // another locale requested reuses its request.
      const id = `${locale}:${name}`
      const loaded = loadedSubsets.get(id) ?? new Set<string>()
      loadedSubsets.set(id, loaded)
      const fresh = subsetsForText(
        loader.unicodeRanges,
        text,
        loader.start,
      ).filter((s) => !loaded.has(s))
      if (fresh.length === 0) continue
      for (const s of fresh) loaded.add(s)
      done.push(loader.load(fresh).waitUntilDone())
    }
    if (done.length === 0) continue
    readyByLocale[locale] = Promise.all([
      localeFontReady(locale),
      ...done,
    ]).then(() => undefined)
  }
}

/** All string values in a (nested) copy object, joined. */
export function collectText(value: unknown): string {
  if (typeof value === "string") return value
  if (Array.isArray(value)) return value.map(collectText).join("")
  if (value && typeof value === "object") {
    return Object.values(value).map(collectText).join("")
  }
  return ""
}
