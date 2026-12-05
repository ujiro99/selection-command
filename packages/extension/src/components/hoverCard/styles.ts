/*
 * Tailwind classes shared by the hover card views (card, result popup,
 * window) and the providers that render into them.
 */

/**
 * Frame of the card attached to the menu and of the result popup.
 * `zoom` follows --sc-zoom-compensation to cancel the browser zoom, so the
 * lengths inside can be plain Tailwind utilities. Outside the menu the
 * variable is unset and nothing is scaled.
 */
export const cardClass =
  "max-w-[320px] px-2.5 py-2 font-[family-name:var(--font-family)] text-sm leading-normal text-gray-700 dark:text-gray-200 [zoom:var(--sc-zoom-compensation,1)]"

/** Scroll area of the card body. The window scrolls by itself instead. */
export const cardScrollClass = "max-h-[360px] overflow-y-auto"

/** Line above a result telling its source, e.g. "Wiktionary · en → ja". */
export const headerClass = "mb-1 text-[11px] text-gray-500 dark:text-gray-400"

/** Status text such as loading or errors. */
export const messageClass = "text-[13px] text-gray-500 dark:text-gray-400"

/** Secondary text, e.g. the lemma or the part of speech. */
export const subtleTextClass = "text-gray-500 dark:text-gray-400"
