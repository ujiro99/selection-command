import type { HoverCardState } from "@/hooks/useHoverCardLoader"
import { HoverCardError, HoverCardLoading } from "./HoverCardMessage"
import type { HoverCardProviderId } from "@/types"

/**
 * The result, in a live region so that screen readers announce it once it
 * replaces the loading message.
 */
export function HoverCardBody({ state, onActivate, provider }: BodyProps) {
  return (
    <div role="status" aria-live="polite">
      <HoverCardContent
        state={state}
        onActivate={onActivate}
        provider={provider}
      />
    </div>
  )
}

type BodyProps = {
  state: HoverCardState
  /** Loads again with a click, when it needs a user activation. */
  onActivate?: () => void
  /** The command's provider, whose messages are shown. */
  provider?: HoverCardProviderId
}

function HoverCardContent({ state, onActivate, provider }: BodyProps) {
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
          provider={provider}
        />
      )
    case "loading":
      return <HoverCardLoading progress={state.progress} provider={provider} />
    default:
      return <HoverCardLoading provider={provider} />
  }
}
