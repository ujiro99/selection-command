import {
  getInfo as getNotoSansJpInfo,
  loadVariableFont as loadNotoSansJp,
} from "@remotion/google-fonts/NotoSansJP"
import {
  getInfo as getNotoSansScInfo,
  loadVariableFont as loadNotoSansSc,
} from "@remotion/google-fonts/NotoSansSC"
import { uiFontReady } from "../theme"
import type { Locale } from "./locale"
import { subsetsForText } from "./unicodeRange"

type Loader = {
  unicodeRanges: Record<string, string>
  load: (subsets: string[]) => { waitUntilDone: () => Promise<void> }
}

/*
 * The subset names are typed as literal unions by @remotion/google-fonts;
 * we compute them at runtime from the same metadata, hence the casts.
 */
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

/** Per locale: resolves when the UI font and its CJK chunks are loaded. */
const readyByLocale: Partial<Record<Locale, Promise<void>>> = {}

/**
 * Resolves when the fonts used for `locale` are loaded. The promise is the
 * same until loadLocaleFonts() loads more chunks for the locale.
 */
export function localeFontReady(locale: Locale): Promise<void> {
  return readyByLocale[locale] ?? uiFontReady
}

/**
 * Load the CJK font chunks needed to draw the given copy. Call at module
 * level with every localized string of a video (all locales at once is
 * fine: only chunks containing the characters are fetched).
 */
export function loadLocaleFonts(
  textByLocale: Partial<Record<Locale, string>>,
): void {
  for (const [locale, text] of Object.entries(textByLocale)) {
    const loader = LOADERS[locale as Locale]
    if (!loader || !text) continue
    const subsets = subsetsForText(loader.unicodeRanges, text)
    if (subsets.length === 0) continue
    const done = loader.load(subsets).waitUntilDone()
    readyByLocale[locale as Locale] = Promise.all([
      localeFontReady(locale as Locale),
      done,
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
