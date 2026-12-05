import { toast } from "sonner"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"
import { PartyPopper } from "lucide-react"
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { SCREEN } from "@/const"
import { BrandMark } from "@/components/brand/BrandMark"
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
          {/* The app icon keeps a transparent margin around its tile, so it
              is drawn larger and pulled in to keep a 28px footprint. */}
          <BrandMark asset="app-icon" size={36} className="-m-1" decorative />
          <span className="text-base font-semibold">
            {t("review_request_title")}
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
