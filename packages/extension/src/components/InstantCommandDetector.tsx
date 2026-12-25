import { useMemo } from "react"
import { Check } from "lucide-react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import {
  useDetectInstantCommand,
  FEEDBACK_DELAY_MS,
  FEEDBACK_MS,
} from "@/hooks/useDetectInstantCommand"
import { useUserSettings } from "@/hooks/useSettings"
import { toPopupSpeedValues } from "@/services/option/popupSpeed"
import { ALIGN, NO_MODIFIER_KEY, SIDE, STARTUP_METHOD } from "@/const"
import type { UserSettings } from "@/types"

// Keeps the feedback clear of the mouse cursor, which extends to the right.
const CURSOR_OFFSET = 16
const MENU_OFFSET = 6
// Time for the menu to be rendered after its delay.
const MENU_RENDER_MS = 50

/**
 * Delay before the feedback shows. When the menu opens on the right too, the
 * feedback waits for it, as its place is below the menu. It does not wait for
 * a menu so late that the feedback is gone before it opens.
 */
function getFeedbackDelay(settings: UserSettings): number {
  const menuOpensOnRight =
    settings.instantCommand?.modifierKey === NO_MODIFIER_KEY &&
    settings.startupMethod?.method === STARTUP_METHOD.TEXT_SELECTION &&
    settings.popupPlacement?.side === SIDE.right
  if (!menuOpensOnRight) return FEEDBACK_DELAY_MS

  const { popupDelay } = toPopupSpeedValues(settings.userStyles)
  if (popupDelay >= FEEDBACK_DELAY_MS + FEEDBACK_MS) return FEEDBACK_DELAY_MS
  return Math.max(FEEDBACK_DELAY_MS, popupDelay + MENU_RENDER_MS)
}

type Props = {
  /** The popup of the menu, while it is rendered. */
  menuElm: HTMLElement | null
}

/**
 * Detects a text selection, executes the instant command, and shows its
 * feedback near the mouse.
 * Must be rendered inside SelectContextProvider to read the selection.
 * App mounts it only while the instant command is enabled.
 */
export function InstantCommandDetector({ menuElm }: Props) {
  const { userSettings } = useUserSettings()
  const feedback = useDetectInstantCommand(getFeedbackDelay(userSettings))

  // The side where the menu actually is, which may differ from the setting
  // when there is no room.
  const belowMenu = feedback != null && menuElm?.dataset.side === SIDE.right

  const anchorRef = useMemo(() => {
    const { x, y } = feedback?.position ?? { x: 0, y: 0 }
    // The wrapper of the popup, unlike the popup, is not scaled while the menu
    // opens.
    const wrapper = belowMenu ? menuElm?.parentElement : null
    return {
      current: {
        getBoundingClientRect: () =>
          // Without the menu, a zero-sized anchor at the mouse position.
          wrapper?.getBoundingClientRect() ?? new DOMRect(x, y, 0, 0),
      },
    }
  }, [feedback, belowMenu, menuElm])

  if (feedback == null) return null

  // The popover moves to the other side by itself when it has no room.
  const placement = belowMenu
    ? { side: SIDE.bottom, align: ALIGN.start, sideOffset: MENU_OFFSET }
    : { side: SIDE.right, align: ALIGN.center, sideOffset: CURSOR_OFFSET }

  return (
    <Popover open>
      <PopoverAnchor virtualRef={anchorRef} />
      <PopoverContent
        role="status"
        {...placement}
        className="pointer-events-none flex items-center gap-1 bg-gray-800 dark:bg-gray-600 px-2 py-1.5 text-xs text-white shadow-md"
      >
        <Check size={14} />
        {feedback.message}
      </PopoverContent>
    </Popover>
  )
}
