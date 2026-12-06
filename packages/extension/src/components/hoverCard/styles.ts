/*
 * Tailwind classes shared by the hover card views (card, result popup,
 * window) and the providers that render into them.
 */

/**
 * Frame of the card attached to the menu.
 * `zoom` follows --sc-zoom-compensation to cancel the browser zoom, so the
 * lengths inside can be plain Tailwind utilities. Outside the menu the
 * variable is unset and nothing is scaled.
 */
export const cardClass =
  "max-w-xs py-3 pr-1.5 pl-4 font-[family-name:var(--font-family)] text-sm leading-normal text-foreground [zoom:var(--sc-zoom-compensation,1)]"

/**
 * Height of the card body's scroll area (HoverCardScroll). The frame keeps
 * a small right padding, so the scrollbar sits near the card edge.
 */
export const cardScrollViewportClass = "max-h-90"

/** Line above a result telling its source, e.g. "Wiktionary · en → ja". */
export const headerClass = "mb-2 text-foreground/70 text-xs font-semibold"

/** Status text such as loading or errors. */
export const messageClass = "text-sm text-foreground/70"

/** Secondary text, e.g. the lemma or the part of speech. */
export const subtleTextClass = "text-muted-foreground"

/** Link to an external page, in the system link color. */
export const linkClass =
  "inline-flex items-center gap-1 text-[color:LinkText] underline underline-offset-2"
