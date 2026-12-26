import { useEffect, useState } from "react"
import { isTextStyleCommand } from "@/lib/commandGuards"
import { getFontCSS, summarizeFontCSS } from "@/services/textStyle/fontStyle"
import type { Command, SelectionCommand } from "@/types"

/**
 * A summary of the font styles to show as the label of a "Get Text Styles"
 * menu item, e.g. "Inter · 16px", so that it is seen without hovering.
 * null for other commands and without a target: the item then shows its
 * title.
 * @param target - The element the selection is in.
 */
export function useTextStyleLabel(
  command: Command | SelectionCommand,
  target: Element | null,
  enabled: boolean,
): string | null {
  const isTextStyle = isTextStyleCommand(command)
  const [label, setLabel] = useState<string | null>(null)

  useEffect(() => {
    // Finding the active font draws on a canvas: after the menu is shown.
    if (!isTextStyle || !enabled || target == null || !target.isConnected) {
      setLabel(null)
      return
    }
    try {
      setLabel(summarizeFontCSS(getFontCSS(target)) || null)
    } catch (e) {
      // The item keeps its title.
      console.warn("Failed to read the text styles", e)
      setLabel(null)
    }
  }, [isTextStyle, enabled, target])

  return label
}
