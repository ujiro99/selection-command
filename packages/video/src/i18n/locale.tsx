import React, { createContext, useContext } from "react"
import { uiFontFamily } from "../theme"
import { localeFontReady } from "./fonts"

/*
 * Languages of the on-screen copy (titles, captions, end card).
 * The mocked web pages stay in English in every language.
 */

export const LOCALES = ["en", "ja", "zh"] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = "en"

/** CJK font used after Inter for each locale (Inter has no CJK glyphs). */
export const CJK_FONT: Partial<Record<Locale, string>> = {
  ja: "Noto Sans JP",
  // Simplified Chinese, as in the extension's zh_CN locale.
  zh: "Noto Sans SC",
}

/**
 * Suffix of the composition id, e.g. "GoogleSearch-ja".
 * English has none so the original ids keep working.
 */
export function localeSuffix(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? "" : `-${locale}`
}

export type LocaleStyle = {
  locale: Locale
  /** Font stack of titles and captions. */
  fontFamily: string
  /** Resolves when the fonts of `fontFamily` are loaded (for measuring). */
  fontReady: Promise<void>
  /**
   * Multiplier for negative letter spacing. Tight tracking suits Latin
   * display text but makes CJK glyphs collide, so it is disabled there.
   */
  tracking: number
}

export function localeStyle(locale: Locale): LocaleStyle {
  const cjk = CJK_FONT[locale]
  return {
    locale,
    fontFamily: cjk
      ? `${uiFontFamily}, "${cjk}", system-ui, sans-serif`
      : `${uiFontFamily}, system-ui, sans-serif`,
    fontReady: localeFontReady(locale),
    tracking: cjk ? 0 : 1,
  }
}

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE)

export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale
  children: React.ReactNode
}) {
  return (
    <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
  )
}

export function useLocale(): Locale {
  return useContext(LocaleContext)
}

/** Font and tracking of the current locale, for localized text. */
export function useLocaleStyle(): LocaleStyle {
  return localeStyle(useLocale())
}
