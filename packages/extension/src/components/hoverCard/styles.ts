/*
 * Tailwind classes shared by the hover card window and the providers that
 * render into it.
 */

/** Line above a result telling its source, e.g. "Wiktionary · en → ja". */
export const headerClass = "mb-2 text-foreground/70 text-xs font-semibold"

/** Status text such as loading or errors. */
export const messageClass = "text-sm text-foreground/70"

/** Secondary text, e.g. the lemma or the part of speech. */
export const subtleTextClass = "text-muted-foreground"

/** Link to an external page, in the system link color. */
export const linkClass =
  "inline-flex items-center gap-1 text-[color:LinkText] underline underline-offset-2"

/**
 * Text that was a link on the page. Not in the link color, as it does not
 * open anything: the text color, faded, and the line more so.
 */
export const linkTextClass =
  "text-foreground/70 decoration-foreground/40 underline underline-offset-2"
