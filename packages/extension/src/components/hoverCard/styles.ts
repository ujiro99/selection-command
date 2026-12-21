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

/** Text in the system link color, also for text that was a link. */
export const linkTextClass =
  "text-[color:LinkText] underline underline-offset-2"

/** Link to an external page. */
export const linkClass = `inline-flex items-center gap-1 ${linkTextClass}`
