import type { HoverCardState } from "@/hooks/useHoverCardLoader"
import { HoverCardError, HoverCardLoading } from "./HoverCardMessage"
import type { HoverCardMessages } from "@/services/hoverCard"
import { t } from "@/services/i18n"
import { messageClass } from "./styles"

/**
 * The result, in a live region so that screen readers announce it once it
 * replaces the loading message.
 */
export function HoverCardBody({ state, onActivate, messages }: BodyProps) {
  return (
    <div role="status" aria-live="polite">
      <HoverCardContent
        state={state}
        onActivate={onActivate}
        messages={messages}
      />
    </div>
  )
}

type BodyProps = {
  state: HoverCardState
  /** Loads again with a click, when it needs a user activation. */
  onActivate?: () => void
  /** Messages of the command's provider, which replace the default ones. */
  messages?: HoverCardMessages
}

function HoverCardContent({ state, onActivate, messages }: BodyProps) {
  switch (state.status) {
    case "success":
      return <>{state.content}</>
    case "error":
      return (
        <HoverCardError
          kind={state.kind}
          sourceLanguage={state.sourceLanguage}
          targetLanguage={state.targetLanguage}
          onActivate={onActivate}
          messages={messages}
        />
      )
    case "empty":
      return (
        <p className={messageClass}>
          {t(messages?.empty ?? "HoverCard_empty")}
        </p>
      )
    case "loading":
      return <HoverCardLoading progress={state.progress} messages={messages} />
    default:
      return <HoverCardLoading messages={messages} />
  }
}
