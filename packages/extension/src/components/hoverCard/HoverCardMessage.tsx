import { Download, LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { t, getUILanguage } from "@/services/i18n"
import type { HoverCardErrorKind } from "@/services/hoverCard"
import { languageName } from "@/services/hoverCard/language"
import { messageClass } from "./styles"
import type { HoverCardProviderId } from "@/types"

const ERROR_KEYS: Record<HoverCardErrorKind, string> = {
  needsActivation: "HoverCard_needsActivation",
  unavailable: "HoverCard_unavailable",
  unsupported: "HoverCard_unsupported",
  notFound: "HoverCard_notFound",
  tooLong: "HoverCard_tooLong",
  notApplicable: "HoverCard_notApplicable",
  failed: "HoverCard_failed",
}

/** Messages of a provider that differ from those of the translation. */
const PROVIDER_ERROR_KEYS: Partial<
  Record<HoverCardProviderId, Partial<Record<HoverCardErrorKind, string>>>
> = {
  currency: {
    unavailable: "HoverCard_currency_unavailable",
    unsupported: "HoverCard_currency_unsupported",
    notApplicable: "HoverCard_currency_notApplicable",
    failed: "HoverCard_currency_failed",
  },
}

const LOADING_KEYS: Partial<Record<HoverCardProviderId, string>> = {
  currency: "HoverCard_currency_loading",
}

const EMPTY_KEYS: Partial<Record<HoverCardProviderId, string>> = {
  currency: "HoverCard_currency_empty",
}

/** Message for a selection that the provider has no result for. */
export const emptyMessage = (provider?: HoverCardProviderId): string =>
  t((provider && EMPTY_KEYS[provider]) ?? "HoverCard_empty")

type ErrorProps = {
  kind: HoverCardErrorKind
  /**
   * The languages, when known: the pair a click downloads the language
   * pack of, or the source language that is not supported.
   */
  sourceLanguage?: string
  targetLanguage?: string
  /** Loads again with the click as a user activation, e.g. to download. */
  onActivate?: () => void
  /** The command's provider, whose messages are shown. */
  provider?: HoverCardProviderId
}

export function HoverCardError({
  kind,
  sourceLanguage,
  targetLanguage,
  onActivate,
  provider,
}: ErrorProps) {
  const providerKey = provider && PROVIDER_ERROR_KEYS[provider]?.[kind]
  if (providerKey) {
    return <p className={messageClass}>{t(providerKey)}</p>
  }
  if (kind === "needsActivation") {
    const languages =
      sourceLanguage && targetLanguage
        ? { source: sourceLanguage, target: targetLanguage }
        : undefined
    return <LanguagePackDownload languages={languages} onClick={onActivate} />
  }
  if (kind === "unsupported" && sourceLanguage) {
    return (
      <p className={messageClass}>
        {t("HoverCard_unsupportedLanguage", [
          languageName(sourceLanguage, getUILanguage()),
        ])}
      </p>
    )
  }
  return <p className={messageClass}>{t(ERROR_KEYS[kind])}</p>
}

/**
 * Asks for a click to download the language pack, which the browser needs
 * before a download. The title, the pair and the button come first, so the
 * button is seen without scrolling in a small window; the note follows.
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
      <Download aria-hidden />
      {t("HoverCard_needsActivation")}
    </>
  )
  const ui = getUILanguage()
  return (
    <div className="flex flex-col items-start gap-2.5">
      <p className="text-foreground text-xs font-medium leading-snug">
        {t("HoverCard_languagePackTitle")}
      </p>
      {languages && (
        <p className="flex flex-wrap items-center gap-1.5 text-sm">
          <LanguageBadge>{languageName(languages.source, ui)}</LanguageBadge>
          <span className="text-muted-foreground">→</span>
          <LanguageBadge>{languageName(languages.target, ui)}</LanguageBadge>
        </p>
      )}
      {onClick ? (
        <Button
          type="button"
          size="sm"
          // Long labels in some languages wrap in a narrow window.
          className="h-auto min-h-7 py-1 text-left whitespace-normal"
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
        >
          {label}
        </Button>
      ) : (
        <p
          className={cn(messageClass, "text-primary flex items-center gap-1.5")}
        >
          {label}
        </p>
      )}
      {/* One sentence per line, as the message has them. */}
      <p className="text-muted-foreground text-xs leading-relaxed whitespace-pre-line">
        {t("HoverCard_languagePackNote")}
      </p>
    </div>
  )
}

/**
 * A language of the pair. Its background is the text color, faded, so it
 * stays visible on the menu's colors set in the user styles.
 */
function LanguageBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="bg-foreground/10 text-foreground rounded-md px-1.5 py-0.5 font-medium">
      {children}
    </span>
  )
}

export function HoverCardLoading({
  progress,
  provider,
}: {
  progress?: number
  provider?: HoverCardProviderId
}) {
  const loadingKey = (provider && LOADING_KEYS[provider]) ?? "HoverCard_loading"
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
          <span className="sr-only">{t(loadingKey)}</span>
        </>
      ) : (
        t(loadingKey)
      )}
    </p>
  )
}
