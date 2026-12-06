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
  notApplicable: "HoverCard_notApplicable",
  failed: "HoverCard_failed",
}

export function HoverCardError({ kind }: { kind: HoverCardErrorKind }) {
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
