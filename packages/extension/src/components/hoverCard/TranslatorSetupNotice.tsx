import { useState } from "react"
import { Settings } from "lucide-react"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  OPERA_AI_SETTINGS_URL,
  type TranslatorSetup,
} from "@/services/hoverCard/translatorSetup"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import { t } from "@/services/i18n"
import { linkClass, messageClass } from "./styles"

const MESSAGES: Record<TranslatorSetup, string> = {
  enableAi: "HoverCard_operaSetup_enableAi",
  downloadModel: "HoverCard_operaSetup_downloadModel",
  modelDownloading: "HoverCard_operaSetup_modelDownloading",
}

/**
 * Asks to set up Opera's on-device AI, which translates the text in this
 * card, with a button that opens its settings. When the browser does not
 * open them, the address to type is shown instead.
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
    <div className="space-y-1">
      <p className={messageClass}>{t(MESSAGES[setup])}</p>
      <button type="button" className={linkClass} onClick={openSettings}>
        <Settings className="size-3" aria-hidden />
        {t("HoverCard_openOperaAiSettings")}
      </button>
      {openFailed && (
        <p className={messageClass}>
          {t("HoverCard_openOperaAiSettings_failed", [OPERA_AI_SETTINGS_URL])}
        </p>
      )}
    </div>
  )
}
