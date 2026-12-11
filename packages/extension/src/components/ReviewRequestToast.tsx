import { toast } from "sonner"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"
import { PartyPopper } from "lucide-react"
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { SCREEN } from "@/const"
import { BrandMark } from "@shared/branding/react"
import { Logo } from "@/components/brand/Logo"
import { useThemeContext } from "@/hooks/useTheme"
import {
  CHROME_WEB_STORE_REVIEWS_URL,
  UTM_SOURCE,
  UTM_MEDIUM,
  withUtmParams,
} from "@shared"

const REVIEW_URL = withUtmParams(CHROME_WEB_STORE_REVIEWS_URL, {
  source: UTM_SOURCE.EXTENSION,
  medium: UTM_MEDIUM.TOAST,
  campaign: "review-request",
})

const BRAND_NAME = "Selection Command"

/** The tileless brand mark, following the color theme. */
function ToastIcon(): JSX.Element {
  const dark = useThemeContext() === "dark"
  return (
    // The mark keeps a transparent margin on its 128 grid, so it is drawn
    // larger and pulled in to keep a 28px footprint.
    <BrandMark
      asset={dark ? "mark-dark" : "mark-light"}
      size={32}
      className="-m-0.5 shrink-0"
      decorative
    />
  )
}

/**
 * The translated title, with the product name drawn as the wordmark. The
 * icon beside it already shows the mark, so the wordmark goes without it.
 */
function ToastTitle(): JSX.Element {
  const [before, ...after] = t("review_request_title").split(BRAND_NAME)
  if (after.length === 0) return <>{before}</>
  return (
    <>
      {before}
      <Logo mark={false} />
      {after.join(BRAND_NAME)}
    </>
  )
}

export function showReviewRequestToast(onAccept: () => void): void {
  sendEvent(
    ANALYTICS_EVENTS.OPEN_DIALOG,
    {
      event_label: "review_request_toast",
    },
    SCREEN.CONTENT_SCRIPT,
  )

  toast.custom(
    (toastId) => (
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg p-4 text-gray-800 dark:text-gray-200">
        <div className="flex flex-row gap-3 items-center mb-2">
          <ToastIcon />
          <span className="text-base font-semibold">
            <ToastTitle />
          </span>
        </div>
        <div className="text-sm mb-4">{t("review_request_message")}</div>
        <div className="flex flex-row gap-3">
          <button
            className="flex-1 h-9 px-3 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium transition hover:bg-gray-50 dark:hover:bg-gray-800"
            onClick={() => {
              toast.dismiss(toastId)
            }}
          >
            {t("review_request_later")}
          </button>
          <button
            className={cn(
              "flex items-center justify-center gap-2 flex-1 h-9 px-3 rounded-md transition",
              "text-sm text-white border border-sky-500 bg-sky-400 hover:bg-sky-500 font-medium hover:scale-110",
            )}
            onClick={() => {
              window.open(REVIEW_URL, "_blank")
              onAccept()
              toast.dismiss(toastId)
              sendEvent(
                ANALYTICS_EVENTS.SHOW_REVIEW_URL,
                {
                  event_label: "review_url_opened",
                },
                SCREEN.CONTENT_SCRIPT,
              )
            }}
          >
            {t("review_request_button")}
            <PartyPopper className="inline" size={17} />
          </button>
        </div>
      </div>
    ),
    {
      duration: 60 * 1000,
    },
  )
}
