import React, { useRef, type CSSProperties } from "react"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverAnchor } from "@/components/ui/popover"
import { useUserSettings } from "@/hooks/useSettings"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import { SIDE } from "@/const"
import { t } from "@/services/i18n"
import { Pin } from "lucide-react"
import type { HoverCardState } from "@/hooks/useHoverCard"
import { HoverCardError, HoverCardLoading } from "./HoverCardMessage"
import { cardClass, cardScrollClass } from "./styles"
import zc from "@/components/zoomCompensation.module.css"

// PopoverContent default
const SIDE_OFFSET = 4

type Props = {
  open: boolean
  state: HoverCardState
  anchorRef: React.RefObject<Element>
  cardProps: React.HTMLAttributes<HTMLDivElement>
  /** Reopens the card as a window that stays open. */
  onKeep: () => void
  /** Shown on the left of the footer, e.g. a suggestion. */
  hint?: React.ReactNode
}

/** Card attached to a menu item that shows the hover card result. */
export function HoverCardPanel({
  open,
  state,
  anchorRef,
  cardProps,
  onKeep,
  hint,
}: Props) {
  const { userSettings } = useUserSettings()
  const isBottom = userSettings?.popupPlacement?.side === SIDE.bottom
  const zoomCompensation = useZoomCompensation()

  const virtualRef = useRef<Element | null>(null)
  virtualRef.current = anchorRef.current

  const visible = open && anchorRef.current != null

  return (
    <Popover open={visible}>
      <PopoverAnchor virtualRef={virtualRef} />
      <PopoverContent
        side={isBottom ? SIDE.bottom : SIDE.top}
        sideOffset={SIDE_OFFSET * zoomCompensation}
        className={cn(
          "bg-background rounded-md border",
          zc.border,
          zc.rounded,
          zc.shadowXl,
        )}
        style={{ "--sc-zoom-compensation": zoomCompensation } as CSSProperties}
        {...cardProps}
      >
        <div className={cardClass}>
          <div className={cardScrollClass}>
            <HoverCardBody state={state} />
          </div>
          {/* Aligns the button text with the body (pr-2.5 minus its px-1.5). */}
          <div className="mt-2 flex items-center justify-between gap-2 pr-1">
            <div className="min-w-0">{hint}</div>
            <button
              type="button"
              className="text-foreground/70 hover:bg-hover hover:text-foreground inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium"
              onClick={onKeep}
            >
              <Pin className="size-3.5 rotate-45" aria-hidden />
              {t("HoverCard_keep")}
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * The result, in a live region so that screen readers announce it once it
 * replaces the loading message.
 */
export function HoverCardBody({ state }: { state: HoverCardState }) {
  return (
    <div role="status" aria-live="polite">
      <HoverCardContent state={state} />
    </div>
  )
}

function HoverCardContent({ state }: { state: HoverCardState }) {
  switch (state.status) {
    case "success":
      return <>{state.content}</>
    case "error":
      return <HoverCardError kind={state.kind} />
    case "loading":
      return <HoverCardLoading progress={state.progress} />
    default:
      return <HoverCardLoading />
  }
}
