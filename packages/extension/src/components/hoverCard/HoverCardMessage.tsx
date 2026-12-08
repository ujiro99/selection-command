import { Download, LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { t, getUILanguage } from "@/services/i18n"
import type { HoverCardErrorKind } from "@/services/hoverCard"
import { languageName } from "@/services/hoverCard/language"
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
  /** The pair whose language pack a click downloads, when known. */
  languages?: { source: string; target: string }
  /** Loads again with the click as a user activation, e.g. to download. */
  onActivate?: () => void
}

export function HoverCardError({ kind, languages, onActivate }: ErrorProps) {
  if (kind === "needsActivation") {
    return <LanguagePackDownload languages={languages} onClick={onActivate} />
  }
  return <p className={messageClass}>{t(ERROR_KEYS[kind])}</p>
}

/**
 * Asks for a click to download the language pack, which the browser needs
 * before a download: which languages, and what the download is.
 */
function LanguagePackDownload({
  languages,
  onClick,
}: {
  languages?: { source: string; target: string }
  onClick?: () => void
}) {
  const label = (
    <>
      <Download className="size-3.5 shrink-0" aria-hidden />
      {t("HoverCard_needsActivation")}
    </>
  )
  const ui = getUILanguage()
  const pair =
    languages &&
    `${languageName(languages.source, ui)} → ${languageName(languages.target, ui)}`
  return (
    <div className="flex flex-col items-start gap-1">
      {onClick ? (
        // The message says "click", so the message itself is what to click.
        <button
          type="button"
          className={cn(
            messageClass,
            "text-primary flex items-center gap-1.5 text-left underline-offset-2 hover:underline",
          )}
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
        >
          {label}
        </button>
      ) : (
        <p
          className={cn(messageClass, "text-primary flex items-center gap-1.5")}
        >
          {label}
        </p>
      )}
      <div className="text-muted-foreground flex flex-col gap-1 pl-5 text-xs">
        {pair && <p>{pair}</p>}
        <p>{t("HoverCard_languagePackNote")}</p>
      </div>
    </div>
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
