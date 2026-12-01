/*
 * Languages of the on-screen copy. Kept free of React and fonts so that
 * the EditSpec schema and the Node scripts can import it.
 *
 * To add a language, add it to LOCALES. For a CJK language, also add its
 * font to CJK_FONT (locale.tsx) and a loader to LOADERS (fonts.ts).
 * Root.tsx registers the compositions of every locale by itself.
 */

export const LOCALES = ["en", "ja", "zh"] as const
export type Locale = (typeof LOCALES)[number]

/** Language of text written without a language (EditSpec, copy). */
export const DEFAULT_LOCALE: Locale = "en"

/** Locales that text is translated into, from DEFAULT_LOCALE. */
export const TRANSLATED_LOCALES = LOCALES.filter(
  (l): l is Exclude<Locale, typeof DEFAULT_LOCALE> => l !== DEFAULT_LOCALE,
)
export type TranslatedLocale = Exclude<Locale, typeof DEFAULT_LOCALE>

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value)
}
