import { LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/services/i18n"
import type { HoverCardErrorKind } from "@/services/hoverCard"
import { messageClass } from "./styles"

const ERROR_KEYS: Record<HoverCardErrorKind, string> = {
  needsActivation: "HoverCard_needsActivation",
  unavailable: "HoverCard_unavailable",
  unsupported: "HoverCard_unsupported",
  notFound: "HoverCard_notFound",
  tooLong: "HoverCard_tooLong",
  notApplicable: "HoverCard_notApplicable",
  failed: "HoverCard_failed",
}

type ErrorProps = {
  kind: HoverCardErrorKind
  /** Loads again with the click as a user activation, e.g. to download. */
  onActivate?: () => void
}

export function HoverCardError({ kind, onActivate }: ErrorProps) {
  if (kind === "needsActivation" && onActivate) {
    // The message says "click", so the message itself is what to click.
    return (
      <button
        type="button"
        className={cn(
          messageClass,
          "text-primary text-left underline-offset-2 hover:underline",
        )}
        onClick={(e) => {
          e.stopPropagation()
          onActivate()
        }}
      >
        {t(ERROR_KEYS[kind])}
      </button>
    )
  }
  return (
    <p
      className={cn(
        messageClass,
        kind === "needsActivation" && "text-primary",
      )}
    >
      {t(ERROR_KEYS[kind])}
    </p>
  )
}

export function HoverCardLoading({ progress }: { progress?: number }) {
  // Progress is only reported while the model is being downloaded.
  const downloading = progress != null && progress < 1
  return (
    <p className={cn(messageClass, "flex items-center gap-1.5")}>
      <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden />
      {downloading ? (
        <>
          {/* Announce the download once, not every percent. */}
          <span aria-hidden>
            {t("HoverCard_downloading", [String(Math.round(progress * 100))])}
          </span>
          <span className="sr-only">{t("HoverCard_loading")}</span>
        </>
      ) : (
        t("HoverCard_loading")
      )}
    </p>
  )
}
