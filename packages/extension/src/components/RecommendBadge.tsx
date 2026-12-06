import { Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

type Props = {
  children: React.ReactNode
  /** Makes the badge a button. */
  onClick?: () => void
  title?: string
  className?: string
}

const baseClass =
  "inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"

/**
 * Small badge that recommends something, e.g. a variable or an option.
 * Shared by the options page and the hover card.
 */
export function RecommendBadge({ children, onClick, title, className }: Props) {
  const content = (
    <>
      <Sparkles
        className="size-3 shrink-0 stroke-emerald-600 dark:stroke-emerald-400"
        aria-hidden
      />
      {children}
    </>
  )
  if (onClick) {
    return (
      <button
        type="button"
        title={title}
        onClick={onClick}
        className={cn(
          baseClass,
          "transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/50",
          className,
        )}
      >
        {content}
      </button>
    )
  }
  return (
    <span title={title} className={cn(baseClass, className)}>
      {content}
    </span>
  )
}
