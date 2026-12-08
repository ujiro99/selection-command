import type { HoverCardState } from "@/hooks/useHoverCardLoader"
import { HoverCardError, HoverCardLoading } from "./HoverCardMessage"

/**
 * The result, in a live region so that screen readers announce it once it
 * replaces the loading message.
 */
export function HoverCardBody({ state, onActivate }: BodyProps) {
  return (
    <div role="status" aria-live="polite">
      <HoverCardContent state={state} onActivate={onActivate} />
    </div>
  )
}

type BodyProps = {
  state: HoverCardState
  /** Loads again with a click, when it needs a user activation. */
  onActivate?: () => void
}

function HoverCardContent({ state, onActivate }: BodyProps) {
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
        />
      )
    case "loading":
      return <HoverCardLoading progress={state.progress} />
    default:
      return <HoverCardLoading />
  }
}
