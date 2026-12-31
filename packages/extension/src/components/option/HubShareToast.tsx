import { toast } from "sonner"
import { Share } from "lucide-react"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"
import {
  ANALYTICS_EVENTS,
  HUB_LINK_ROUTE,
  sendEvent,
} from "@/services/analytics"
import { recordHubLinkClick } from "@/services/optionScreenAnalytics"
import { SCREEN } from "@/const"
import { shareCommandToHub, isHubRegistered } from "@/services/hubShare"
import type { SelectionCommand } from "@/types"

// Delay before showing the toast so it doesn't overlap the dialog's close animation.
const SHOW_DELAY_MS = 2000

/**
 * Shows a one-time toast on the options page suggesting the user share a
 * newly created command to the Selection Command Hub. `onShown` is invoked
 * whenever the toast is dismissed — by clicking either button, or via the
 * auto-close timeout — so callers can persist a "don't show again" flag as
 * soon as the toast has been presented.
 */
export function showHubShareToast(
  command: SelectionCommand,
  onShown: () => void,
): void {
  setTimeout(() => {
    showHubShareToastNow(command, onShown)
  }, SHOW_DELAY_MS)
}

function showHubShareToastNow(
  command: SelectionCommand,
  onShown: () => void,
): void {
  sendEvent(
    ANALYTICS_EVENTS.OPEN_DIALOG,
    {
      event_label: "hub_share_toast",
    },
    SCREEN.OPTION,
  )

  toast.custom(
    (toastId) => (
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg px-5 py-4 text-gray-800 dark:text-gray-200">
        <div className="flex flex-row gap-2 items-center mb-4">
          <img
            src="/party_popper.png"
            alt="party popper"
            width="40"
            className="pointer-events-none select-none animate-popup"
            style={{ animationDelay: "500ms" }}
          />
          <div>
            <span className="text-lg font-bold">
              {t("hub_share_toast_title")}
            </span>
            <br />
            <span className="text-sm">{t("hub_share_toast_message")}</span>
          </div>
        </div>
        <div className="flex flex-row gap-3">
          <button
            type="button"
            className="flex-1 h-9 px-3 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium transition hover:bg-hover"
            onClick={() => {
              toast.dismiss(toastId)
              onShown()
            }}
          >
            {t("hub_share_toast_later")}
          </button>
          <button
            type="button"
            className={cn(
              "flex items-center justify-center gap-2 flex-1 h-9 px-3 rounded-lg transition",
              "text-base text-white border border-sky-600 bg-sky-500 hover:bg-sky-600 font-medium hover-grow-lg",
            )}
            onClick={async () => {
              shareCommandToHub(command)

              // Users who have never signed in to the hub are redirected to
              // the sign-up page instead (see shareCommandToHub in
              // services/hub/serviceWorker.ts); nothing is actually shared yet,
              // so skip the share analytics event for this case.
              const registered = await isHubRegistered()
              if (registered) {
                sendEvent(
                  ANALYTICS_EVENTS.COMMAND_SHARE,
                  {
                    event_label: "hub-share-toast",
                  },
                  SCREEN.OPTION,
                )
              } else {
                recordHubLinkClick(HUB_LINK_ROUTE.SHARE_TOAST)
              }

              toast.dismiss(toastId)
              onShown()
            }}
          >
            <Share className="inline" size={16} />
            {t("hub_share_toast_button")}
          </button>
        </div>
      </div>
    ),
    {
      duration: 60 * 1000,
      onAutoClose: () => {
        onShown()
      },
    },
  )
}
