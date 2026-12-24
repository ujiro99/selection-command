import { useEffect, useState } from "react"
import { Check, Copy } from "lucide-react"
import { t } from "@/services/i18n"

/** How long the button tells that it copied. */
const COPIED_MS = 1500

/** Button that copies the number of the converted amount. */
export function CopyAmountButton({ text }: { text: string }) {
  // Counts the copies, so that another click restarts the timer.
  const [copies, setCopies] = useState(0)
  const copied = copies > 0

  useEffect(() => {
    if (copies === 0) return
    const timer = window.setTimeout(() => setCopies(0), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copies])

  const onClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    // The clipboard of the window the button is in: in Picture-in-Picture,
    // the window of this script has no focus and may not write.
    const view = e.currentTarget.ownerDocument.defaultView ?? window
    try {
      await view.navigator.clipboard.writeText(text)
      setCopies((n) => n + 1)
    } catch (err) {
      console.error("Failed to copy the converted amount", err)
    }
  }

  const label = t(
    copied ? "HoverCard_currency_copied" : "HoverCard_currency_copy",
  )
  const Icon = copied ? Check : Copy
  return (
    <button
      type="button"
      className="text-foreground/70 hover:bg-hover hover:text-foreground inline-flex shrink-0 items-center rounded-sm p-1.5"
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  )
}
