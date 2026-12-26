import { Check, Copy } from "lucide-react"
import { useCopy } from "@/hooks/useCopy"
import { t } from "@/services/i18n"

/** Button that copies the number of the converted amount. */
export function CopyAmountButton({ text }: { text: string }) {
  const { state, copy } = useCopy()
  const copied = state === "copied"

  const label = t(
    copied ? "HoverCard_currency_copied" : "HoverCard_currency_copy",
  )
  const Icon = copied ? Check : Copy
  return (
    <button
      type="button"
      className="text-foreground/70 hover:bg-hover hover:text-foreground inline-flex shrink-0 items-center rounded-sm p-1.5"
      onClick={(e) => void copy(e, text)}
      aria-label={label}
      title={label}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  )
}
