import { RecommendBadge } from "@/components/RecommendBadge"
import { Ipc, ServiceWorkerCommand, type OpenOptionProps } from "@/services/ipc"
import { t } from "@/services/i18n"
import { reportHoverCardAction } from "@/services/hoverCard/analytics"

/**
 * Suggests turning on the dictionary for a single word.
 * Opens the command's edit dialog, where the user turns it on: the switch
 * says that the word is sent to Wiktionary (opt-in).
 */
export function WordLookupHint({ commandId }: { commandId: string }) {
  const open = () => {
    reportHoverCardAction("word_lookup_hint")
    Ipc.send<OpenOptionProps>(ServiceWorkerCommand.openOption, {
      editCommandId: commandId,
    })
  }
  return (
    <RecommendBadge onClick={open} title={t("HoverCard_wordLookupHint_title")}>
      {t("HoverCard_wordLookupHint")}
    </RecommendBadge>
  )
}
