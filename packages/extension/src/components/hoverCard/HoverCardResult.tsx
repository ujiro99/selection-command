import { useEffect } from "react"
import { useHoverCardLoader } from "@/hooks/useHoverCardLoader"
import { hoverCardMessages } from "@/services/hoverCard"
import type { HoverCardSelection } from "@/services/hoverCard/selection"
import { cn } from "@/lib/utils"
import type { HoverCardOption } from "@/types"
import { HoverCardBody } from "./HoverCardBody"
import css from "./HoverCardWindow.module.css"

type Props = {
  option: HoverCardOption
  /** Keep the object while its value stays the same (see the loader). */
  selection: HoverCardSelection
}

/**
 * The result of a hover card command inside the page, for the result popup:
 * used in incognito, where the hover card window cannot open.
 */
export function HoverCardResult({ option, selection }: Props) {
  const { state, load } = useHoverCardLoader(option, selection)

  useEffect(() => {
    if (selection.text) void load()
  }, [selection, load])

  return (
    <div
      className={cn(
        css.window,
        css.inPage,
        "text-foreground overflow-y-auto text-sm leading-normal",
      )}
    >
      <HoverCardBody
        // No text is never loaded: say so instead of loading forever.
        state={selection.text ? state : { status: "empty" }}
        // A click in the page is a user activation, which allows a model
        // download.
        onActivate={load}
        messages={hoverCardMessages(option.provider)}
      />
    </div>
  )
}
