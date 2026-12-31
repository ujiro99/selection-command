import { useEffect } from "react"
import { toast } from "sonner"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { Settings } from "@/services/settings/settings"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import {
  subscribeCommandExecuted,
} from "@/components/onboarding/onboardingEvents"
import { Logo } from "@/components/brand/Logo"
import { SCREEN } from "@/const"

// The hint follows the user's first command on a regular page. The service
// worker counts the run on its own, so the count read here may or may not
// include it yet: up to 1 still means "first command". Commands run during
// the onboarding are not counted.
const MAX_EXECUTION_COUNT = 1

// Long enough to still be there when the user comes back from a command that
// opened another window.
const TOAST_DURATION_MS = 2 * 60 * 1000

const sendClick = (label: "open_option" | "later") =>
  sendEvent(
    ANALYTICS_EVENTS.COMMAND_ADD_HINT_CLICK,
    { event_label: label },
    SCREEN.CONTENT_SCRIPT,
  )

function showCommandAddHintToast(): void {
  sendEvent(ANALYTICS_EVENTS.COMMAND_ADD_HINT_SHOWN, {}, SCREEN.CONTENT_SCRIPT)

  toast.custom(
    (toastId) => (
      <div
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg p-4 text-gray-800 dark:text-gray-200"
        data-testid="command-add-hint"
      >
        <div className="mb-1">
          <Logo />
        </div>
        <div className="text-base font-semibold mb-1">
          {t("commandAddHint_title")}
        </div>
        <div className="text-sm mb-4">{t("commandAddHint_message")}</div>
        <div className="flex flex-row gap-3">
          <button
            type="button"
            className="flex-1 h-9 px-3 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium transition hover:bg-gray-50 dark:hover:bg-gray-800"
            onClick={() => {
              sendClick("later")
              toast.dismiss(toastId)
            }}
          >
            {t("commandAddHint_later")}
          </button>
          <button
            type="button"
            className={cn(
              "flex items-center justify-center flex-1 h-9 px-3 rounded-md transition",
              "text-sm text-white border border-sky-500 bg-sky-400 hover:bg-sky-500 font-medium",
            )}
            onClick={() => {
              sendClick("open_option")
              Ipc.send(ServiceWorkerCommand.openOption).catch((e) =>
                console.error("Failed to open the option page", e),
              )
              toast.dismiss(toastId)
            }}
          >
            {t("commandAddHint_open")}
          </button>
        </div>
      </div>
    ),
    { duration: TOAST_DURATION_MS },
  )
}

async function showIfFirstCommand(): Promise<void> {
  try {
    const stats = await enhancedSettings.getSection(
      CACHE_SECTIONS.USER_STATS,
      true,
    )
    if (stats?.hasShownCommandAddHint) return
    if ((stats?.commandExecutionCount ?? 0) > MAX_EXECUTION_COUNT) return
    // Saved before showing, so a failure to save never shows it again and again.
    await Settings.updateUserStats("hasShownCommandAddHint", () => true)
    showCommandAddHintToast()
  } catch (e) {
    console.warn("Failed to show the command add hint", e)
  }
}

/**
 * Tells a new user, once, that they can add and edit commands in the
 * settings, right after their first command on a regular page. Uninstall
 * survey answers include not knowing how to add a command.
 * Checks only the first command run on each page, so later runs cost nothing.
 */
export function CommandAddHint(): null {
  useEffect(() => {
    let checked = false
    const unsubscribe = subscribeCommandExecuted(() => {
      if (checked) return
      checked = true
      void showIfFirstCommand()
    })
    return unsubscribe
  }, [])
  return null
}
