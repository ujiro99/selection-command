import { useMemo } from "react"
import { Check } from "lucide-react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { useDetectInstantCommand } from "@/hooks/useDetectInstantCommand"
import { useUserSettings } from "@/hooks/useSettings"
import { NO_MODIFIER_KEY, SIDE } from "@/const"

// Keeps the feedback clear of the mouse cursor, which extends to the right.
const CURSOR_OFFSET = 16

/**
 * Detects a text selection, executes the instant command, and shows its
 * feedback near the mouse.
 * Must be rendered inside SelectContextProvider to read the selection.
 * App mounts it only while the instant command is enabled.
 */
export function InstantCommandDetector() {
  const feedback = useDetectInstantCommand()
  const { userSettings } = useUserSettings()

  // Without a modifier key the menu is shown too: avoid it when it is on the
  // right. The popover itself moves to the other side when it has no room.
  const menuOnRight =
    userSettings.instantCommand?.modifierKey === NO_MODIFIER_KEY &&
    userSettings.popupPlacement?.side === SIDE.right

  // A zero-sized anchor at the mouse position.
  const anchorRef = useMemo(() => {
    const { x, y } = feedback?.position ?? { x: 0, y: 0 }
    return { current: { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) } }
  }, [feedback])

  if (feedback == null) return null

  return (
    <Popover open>
      <PopoverAnchor virtualRef={anchorRef} />
      <PopoverContent
        role="status"
        side={menuOnRight ? SIDE.left : SIDE.right}
        sideOffset={CURSOR_OFFSET}
        className="pointer-events-none flex items-center gap-1 bg-gray-800 dark:bg-gray-600 px-2 py-1.5 text-xs text-white shadow-md"
      >
        <Check size={14} />
        {feedback.message}
      </PopoverContent>
    </Popover>
  )
}
