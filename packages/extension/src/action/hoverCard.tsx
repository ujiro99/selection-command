import type { ExecuteCommandParams } from "@/types"
import { isHoverCardCommand } from "@/lib/commandGuards"
import {
  loadHoverCard,
  resolveTargetLanguage,
  HoverCardError,
} from "@/services/hoverCard"
import { HoverCardError as HoverCardErrorView } from "@/components/hoverCard/HoverCardMessage"
import { cardClass, cardScrollClass } from "@/components/hoverCard/styles"

/**
 * Entry point for HOVER_CARD commands executed without hovering
 * (e.g. shortcut keys). The menu item handles hover by itself.
 * The returned node is shown in the result popup.
 */
export const HoverCard = {
  async execute({ command, selectionText }: ExecuteCommandParams) {
    if (!isHoverCardCommand(command)) return

    try {
      const option = command.hoverCardOption
      const content = await loadHoverCard(option, selectionText, {
        signal: new AbortController().signal,
        ctx: {
          targetLanguage: resolveTargetLanguage(option),
          pageLang: document.documentElement.lang,
        },
      })
      if (content == null) return
      return (
        <div className={cardClass}>
          <div className={cardScrollClass}>{content}</div>
        </div>
      )
    } catch (e) {
      const kind = e instanceof HoverCardError ? e.kind : "failed"
      return (
        <div className={cardClass}>
          <HoverCardErrorView kind={kind} />
        </div>
      )
    }
  },
}
