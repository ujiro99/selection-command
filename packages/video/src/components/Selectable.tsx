import React from "react"
import { colors } from "../theme"

type SelectableProps = {
  text: string
  /** 0..1 portion of the text that is selected, from the start. */
  progress: number
  color?: string
}

/**
 * Inline text that can be shown as (partially) selected.
 * The selection grows character by character, like a mouse drag.
 * The text never wraps, so its measured rect stays a single line box.
 */
export const Selectable = React.forwardRef<HTMLSpanElement, SelectableProps>(
  function Selectable({ text, progress, color = colors.selection }, ref) {
    const count = Math.round(text.length * Math.min(Math.max(progress, 0), 1))
    return (
      <span ref={ref} style={{ whiteSpace: "nowrap" }}>
        <span style={{ background: count > 0 ? color : undefined }}>
          {text.slice(0, count)}
        </span>
        {text.slice(count)}
      </span>
    )
  },
)
