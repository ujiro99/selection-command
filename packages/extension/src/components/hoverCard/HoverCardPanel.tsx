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
import { cardClass, cardScrollViewportClass } from "./styles"
import { HoverCardScroll } from "./HoverCardScroll"
import zc from "@/components/zoomCompensation.module.css"

// PopoverContent default
const SIDE_OFFSET = 4

type Props = {
  open: boolean
  state: HoverCardState
  anchorRef: React.RefObject<Element>
  cardProps: React.HTMLAttributes<HTMLDivElement>
  /** Reopens the card as a window that stays open, where the card is. */
  onKeep: (card: Element | null) => void
  /** Loads again with a click on the card, e.g. to download a model. */
  onActivate: () => void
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
  onActivate,
  hint,
}: Props) {
  const cardRef = useRef<HTMLDivElement>(null)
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
        <div ref={cardRef} className={cardClass}>
          <HoverCardScroll viewportClassName={cardScrollViewportClass}>
            <HoverCardBody state={state} onActivate={onActivate} />
          </HoverCardScroll>
          {/*
           * Aligns the button text with the body text without a scrollbar:
           * pr-1 plus the button's px-1.5 equals the scroll area's pr-2.5.
           */}
          <div className="mt-2 flex items-center justify-between gap-2 pr-1">
            <div className="min-w-0">{hint}</div>
            <button
              type="button"
              // Grows a little on hover, as EditButton does.
              className="group/keep hover-grow-sm inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              onClick={() => onKeep(cardRef.current)}
            >
              <Pin
                className="size-3.5 rotate-45 fill-gray-300 stroke-gray-500 transition-colors group-hover/keep:stroke-gray-700 dark:fill-gray-600 dark:stroke-gray-400 dark:group-hover/keep:stroke-gray-200"
                aria-hidden
              />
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
      return <HoverCardError kind={state.kind} onActivate={onActivate} />
    case "loading":
      return <HoverCardLoading progress={state.progress} />
    default:
      return <HoverCardLoading />
  }
}
