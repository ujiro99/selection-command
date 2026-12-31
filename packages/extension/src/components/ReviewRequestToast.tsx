import { toast } from "sonner"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"
import { PartyPopper } from "lucide-react"
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { SCREEN } from "@/const"
import { Logo } from "@/components/brand/Logo"
import { UTM_SOURCE, UTM_MEDIUM, withUtmParams } from "@shared"
import { getStoreUrls } from "@/services/installStore"

// The review page of the store the extension was installed from (#692).
// Built on click, not at load: this module loads in every page's content
// script, while the toast is rarely shown.
const getReviewUrl = (): string =>
  withUtmParams(getStoreUrls().reviews, {
    source: UTM_SOURCE.EXTENSION,
    medium: UTM_MEDIUM.TOAST,
    campaign: "review-request",
  })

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
        {/* The logo stands alone as the brand signature, so the title can
            stay a short sentence without the product name. */}
        <div className="mb-1">
          <Logo />
        </div>
        <div className="text-base font-semibold mb-1">
          {t("review_request_title")}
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
              window.open(getReviewUrl(), "_blank")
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
