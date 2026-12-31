/**
 * Defaults of the HOVER_CARD commands, shared by the default command sets and
 * the command editor. Kept apart from the settings schema, so that the content
 * script and the service worker can use them without loading zod.
 */
import { HOVER_CARD_SYSTEM_LANGUAGE } from "./language"

// Hugeicons "chat-translate" (MIT, see public/third-party): a "文" glyph in a
// speech bubble, modified. The bubble is filled with a translucent gray so that
// it still reads when recolored through a mask. The viewBox is cropped to the
// bubble so the icon has no margin. URL-encoded rather than base64 to stay
// within the 1000-character limit of iconUrl.
export const HOVER_CARD_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1.2 1.2 21.6 21.6' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath fill='%236b7280' fill-opacity='.08' d='M2 10.5C2 9.7 2 9 2 8.2C2.1 5.9 2.2 4.7 3.1 3.7C4.1 2.7 5.3 2.7 7.8 2.6C9.1 2.5 10.5 2.5 12 2.5C13.5 2.5 14.9 2.5 16.2 2.6C18.7 2.7 19.9 2.7 20.9 3.7C21.8 4.7 21.9 5.9 22 8.2C22 9 22 9.7 22 10.5C22 11.3 22 12 22 12.8C21.9 15.1 21.8 16.3 20.9 17.3C19.9 18.3 18.7 18.3 16.2 18.4C15.5 18.4 14.8 18.5 14 18.5C13.2 18.5 12.9 18.5 12.5 18.6C12.2 18.8 11.9 19 11.4 19.5L9.2 21.3C9.1 21.4 8.9 21.5 8.7 21.5C8.3 21.5 8 21.2 8 20.8V18.4C7.9 18.4 7.8 18.4 7.8 18.4C5.3 18.3 4.1 18.3 3.1 17.3C2.2 16.3 2.1 15.1 2 12.8C2 12 2 11.3 2 10.5Z'/%3E%3Cpath d='M12 7.5V6M8 7.5H16M9 15C11.7 13.2 13.8 10.8 14.5 7.5M13.5 13.5C11.9 12.2 11 10.8 10.7 10'/%3E%3C/svg%3E"

// Hugeicons "exchange-dollar" (MIT, see public/third-party), modified in the
// same way as the icon above: a translucent fill, and no margin.
export const CURRENCY_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1.2 1.2 21.6 21.6' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='10' fill='%236b7280' fill-opacity='.08' stroke='none'/%3E%3Cpath d='M15 8h-4a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9m3-10v12M6 8V7c0-1.414 0-2.121-.44-2.56C5.122 4 4.415 4 3 4H2m16 12v1c0 1.414 0 2.121.44 2.56c.439.44 1.146.44 2.56.44h1'/%3E%3Cpath d='M10 2.2q.97-.198 2-.2c5.523 0 10 4.477 10 10a9.97 9.97 0 0 1-2.859 7M14 21.8q-.97.198-2 .2C6.477 22 2 17.523 2 12a9.97 9.97 0 0 1 3-7.141'/%3E%3C/svg%3E"

/** Icon and options of a new translate command. */
export const TRANSLATE_HOVER_CARD_DEFAULTS = {
  iconUrl: HOVER_CARD_DEFAULT_ICON_URL,
  hoverCardOption: {
    provider: "translate" as const,
    targetLanguage: HOVER_CARD_SYSTEM_LANGUAGE,
    // Sends the word to Wiktionary; the user turns it on (opt-in).
    wordLookup: false,
  },
}
