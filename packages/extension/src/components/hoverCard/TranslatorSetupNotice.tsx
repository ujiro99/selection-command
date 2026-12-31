import { useState } from "react"
import { Settings } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  OPERA_AI_SETTINGS_URL,
  type TranslatorSetup,
} from "@/services/hoverCard/translatorSetup"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import { t } from "@/services/i18n"
import { messageClass } from "./styles"

const MESSAGES: Record<TranslatorSetup, string> = {
  enableAi: "HoverCard_operaSetup_enableAi",
  downloadModel: "HoverCard_operaSetup_downloadModel",
  modelDownloading: "HoverCard_operaSetup_modelDownloading",
}

/**
 * Asks to set up Opera's on-device AI, which translates the text in this
 * card, with a button that opens its settings. When the browser does not
 * open them, the address to type is shown instead.
 * A panel of its own, as a step to take, apart from the link to a site that
 * may follow it; the button is the action, as the download's is.
 */
export function TranslatorSetupNotice({ setup }: { setup: TranslatorSetup }) {
  const [openFailed, setOpenFailed] = useState(false)
  const openSettings = () => {
    reportHoverCardAction("opera_ai_settings")
    Ipc.send<undefined, boolean>(ServiceWorkerCommand.openOperaAiSettings)
      .then((opened) => setOpenFailed(opened !== true))
      .catch((e) => {
        console.error("Failed to open the settings of Opera AI", e)
        setOpenFailed(true)
      })
  }
  return (
    <section className="bg-muted/60 space-y-2.5 rounded-lg p-3">
      <p className="text-foreground text-sm leading-relaxed">
        {t(MESSAGES[setup])}
      </p>
      <Button
        type="button"
        size="sm"
        // Long labels in some languages wrap in a narrow window.
        className="h-auto min-h-7 gap-1.5 py-1 text-left whitespace-normal"
        onClick={openSettings}
      >
        <Settings className="size-3.5 shrink-0" aria-hidden />
        {t("HoverCard_openOperaAiSettings")}
      </Button>
      {openFailed && (
        <p className={messageClass}>
          {t("HoverCard_openOperaAiSettings_failed", [OPERA_AI_SETTINGS_URL])}
        </p>
      )}
    </section>
  )
}
