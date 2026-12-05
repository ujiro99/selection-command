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
  "max-w-xs py-3 pr-1.5 pl-4 font-[family-name:var(--font-family)] text-sm leading-normal text-foreground [zoom:var(--sc-zoom-compensation,1)]"

/**
 * Scroll area of the card body. The window scrolls by itself instead.
 * The card keeps a small right padding and this area adds the rest, so
 * that the scrollbar sits near the card edge with a gap before the text.
 * Without a scrollbar, the text has the same padding on both sides.
 */
export const cardScrollClass = "max-h-90 overflow-y-auto pr-2.5"

/** Line above a result telling its source, e.g. "Wiktionary · en → ja". */
export const headerClass = "mb-1 text-foreground/70 text-xs font-semibold"

/** Status text such as loading or errors. */
export const messageClass = "text-sm text-muted-foreground"

/** Secondary text, e.g. the lemma or the part of speech. */
export const subtleTextClass = "text-muted-foreground"

/** Link to an external page, in the system link color. */
export const linkClass =
  "inline-flex items-center gap-1 text-[color:LinkText] underline underline-offset-2"
