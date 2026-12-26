import React, { useMemo, useRef, type CSSProperties } from "react"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverAnchor } from "@/components/ui/popover"

import { useUserSettings } from "@/hooks/useSettings"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import { toCssVariables } from "@/services/option/userStyles"
import popupCss from "@/components/Popup.module.css"
import { SIDE } from "@/const"
import css from "./ResultPopup.module.css"
import zc from "@/components/zoomCompensation.module.css"

// PopoverContent default
const SIDE_OFFSET = 4

type PopupProps = {
  visible: boolean
  /** An element, or anything else that has a place on the page. */
  positionRef: React.RefObject<Pick<Element, "getBoundingClientRect">>
  children: React.ReactNode
  className?: string
  /** Placed on the side of the popup menu when omitted. */
  side?: SIDE
  sideOffset?: number
}

export function ResultPopup(props: PopupProps) {
  const { userSettings } = useUserSettings()
  const placement = userSettings?.popupPlacement
  const isBottom = placement?.side === SIDE.bottom
  const zoomCompensation = useZoomCompensation()

  // The colors set in the user styles, as on the popup menu.
  const userStyles = useMemo(
    () => toCssVariables(userSettings?.userStyles),
    [userSettings?.userStyles],
  )

  const visible = props.visible && props.positionRef.current != null

  const virtualRef = useRef<PopupProps["positionRef"]["current"]>(null)
  if (props.positionRef) virtualRef.current = props.positionRef.current

  return (
    <Popover open={visible}>
      <PopoverAnchor virtualRef={virtualRef} />
      <PopoverContent
        side={props.side ?? (isBottom ? SIDE.bottom : SIDE.top)}
        sideOffset={(props.sideOffset ?? SIDE_OFFSET) * zoomCompensation}
        className={cn(
          "bg-background rounded-md border",
          zc.border,
          zc.rounded,
          zc.shadowXl,
          props.className,
        )}
        // Set here as well: results of the context menu and shortcuts are
        // rendered outside the popup menu that sets it.
        style={{ "--sc-zoom-compensation": zoomCompensation } as CSSProperties}
      >
        <div
          className={cn(popupCss.popup, css.resultPopup, "bg-background")}
          style={userStyles}
        >
          {props.children}
        </div>
      </PopoverContent>
    </Popover>
  )
}
