import { ExternalLink } from "lucide-react"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { getWindowPosition } from "@/services/screen"
import { resolvePopupSize } from "@/services/option/defaultSettings"
import { TRANSLATE_SITE_POPUP_ID } from "@/services/hoverCard/translateSite"
import { POPUP_TYPE } from "@/const"
import { linkClass } from "./styles"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"
import type { OpenPopupProps } from "@/services/chrome"

type Props = {
  url: string
  children: React.ReactNode
}

/**
 * Link that opens a translation site in a popup window, as search commands
 * do. A middle click or a modifier click still opens it as a plain link.
 */
export function TranslateSiteLink({ url, children }: Props) {
  const onClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    reportHoverCardAction("translate_site")
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    e.stopPropagation()
    // Place the popup at the pointer, in screen coordinates.
    const { clientX, clientY } = e
    const windowPosition = await getWindowPosition()
    Ipc.send<OpenPopupProps>(ServiceWorkerCommand.openPopup, {
      commandId: TRANSLATE_SITE_POPUP_ID,
      url,
      top: Math.floor(windowPosition.top + clientY),
      left: Math.floor(windowPosition.left + clientX),
      ...resolvePopupSize(),
      type: POPUP_TYPE.POPUP,
    })
  }

  return (
    <a
      className={linkClass}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
    >
      {children}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  )
}
