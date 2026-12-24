import { useEffect, useRef, useState } from "react"
import { Check, Copy } from "lucide-react"
import { fontPropertyName, toCssText } from "@/services/textStyle/fontStyle"
import { t } from "@/services/i18n"
import { headerClass, subtleTextClass } from "./styles"

// How long the button tells that the styles were copied.
const COPIED_MS = 1500

type CopyState = "idle" | "copied" | "failed"

/** The font styles of the selected text, with a button to copy them as CSS. */
export function TextStyleResult({ styles }: { styles: FontCSS }) {
  const [copyState, setCopyState] = useState<CopyState>("idle")
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async () => {
    window.clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(toCssText(styles))
      setCopyState("copied")
    } catch (e) {
      console.warn("Failed to copy the text styles", e)
      setCopyState("failed")
    }
    timer.current = window.setTimeout(() => setCopyState("idle"), COPIED_MS)
  }

  const copyLabel =
    copyState === "copied"
      ? t("HoverCard_textStyle_copied")
      : copyState === "failed"
        ? t("HoverCard_textStyle_copyFailed")
        : t("HoverCard_textStyle_copy")

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className={`${headerClass} mb-0`}>
          {t("HoverCard_textStyle_header")}
        </p>
        <button
          type="button"
          className="text-foreground/70 hover:bg-hover hover:text-foreground inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium"
          onClick={() => void copy()}
        >
          {copyState === "copied" ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          <span aria-live="polite">{copyLabel}</span>
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 select-text">
        {Object.entries(styles).map(([key, value]) => (
          <div key={key} className="contents">
            <dt className={`${subtleTextClass} whitespace-nowrap`}>
              {fontPropertyName(key)}
            </dt>
            <dd className="flex min-w-0 items-center gap-1.5 break-all">
              {key === "color" && (
                <span
                  className="border-foreground/20 inline-block size-3 shrink-0 rounded-sm border"
                  style={{ backgroundColor: value }}
                  aria-hidden
                />
              )}
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
