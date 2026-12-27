import { useMemo } from "react"
import { Check } from "lucide-react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import {
  useDetectInstantCommand,
  FEEDBACK_DELAY_MS,
  FEEDBACK_MS,
} from "@/hooks/useDetectInstantCommand"
import { ResultPopup } from "@/components/result/ResultPopup"
import { useUserSettings } from "@/hooks/useSettings"
import { toPopupSpeedValues } from "@/services/option/popupSpeed"
import { ALIGN, NO_MODIFIER_KEY, SIDE, STARTUP_METHOD } from "@/const"
import type { Point, UserSettings } from "@/types"

// Keeps the feedback clear of the mouse cursor, which extends to the right
// and downwards.
const CURSOR_OFFSET = 16
const CURSOR_OFFSET_BELOW = 24
const MENU_OFFSET = 6
// Time for the menu to be rendered after its delay.
const MENU_RENDER_MS = 50

/**
 * Delay before the feedback shows. When the menu opens on the right too, the
 * feedback waits for it, as its place is below the menu. It does not wait for
 * a menu so late that the feedback is gone before it opens.
 */
function getFeedbackDelay(settings: UserSettings, withMenu: boolean): number {
  const menuOpensOnRight =
    withMenu &&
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

/** An anchor for a popover: the element, or the mouse position without it. */
function useAnchor(
  position: Point | undefined,
  elm: Element | null | undefined,
) {
  return useMemo(() => {
    const { x, y } = position ?? { x: 0, y: 0 }
    return {
      current: {
        getBoundingClientRect: () =>
          elm?.getBoundingClientRect() ?? new DOMRect(x, y, 0, 0),
      },
    }
  }, [position, elm])
}

const BELOW_MENU = { side: SIDE.bottom, sideOffset: MENU_OFFSET }
const RIGHT_OF_CURSOR = { side: SIDE.right, sideOffset: CURSOR_OFFSET }

/** Where the result goes, by the side of the menu shown along with it. */
const RESULT_PLACEMENT: Record<SIDE, { side: SIDE; sideOffset: number }> = {
  [SIDE.top]: { side: SIDE.bottom, sideOffset: CURSOR_OFFSET_BELOW },
  [SIDE.bottom]: { side: SIDE.top, sideOffset: CURSOR_OFFSET },
  [SIDE.left]: RIGHT_OF_CURSOR,
  [SIDE.right]: BELOW_MENU,
}

/**
 * Detects a text selection, executes the instant command, and shows its
 * feedback or its result near the mouse.
 * Must be rendered inside SelectContextProvider to read the selection.
 * App mounts it only while the instant command is enabled.
 */
export function InstantCommandDetector({ menuElm }: Props) {
  const { userSettings } = useUserSettings()
  // With a modifier key, the menu does not open along with the command.
  const withMenu = userSettings.instantCommand?.modifierKey === NO_MODIFIER_KEY
  const { feedback, result } = useDetectInstantCommand(
    getFeedbackDelay(userSettings, withMenu),
  )

  // The side where the menu actually is, which may differ from the setting
  // when there is no room.
  const menuSide = menuElm?.dataset.side as SIDE | undefined
  const belowMenu = menuSide === SIDE.right
  // The wrapper of the popup, unlike the popup, is not scaled while the menu
  // opens.
  const menuWrapper = belowMenu ? menuElm?.parentElement : null
  const feedbackAnchor = useAnchor(feedback?.position, menuWrapper)
  const resultAnchor = useAnchor(result?.position, menuWrapper)

  // The popover moves to the other side by itself when it has no room.
  const feedbackPlacement = belowMenu
    ? { ...BELOW_MENU, align: ALIGN.start }
    : { ...RIGHT_OF_CURSOR, align: ALIGN.center }

  const getResultPlacement = () => {
    if (!withMenu) return { sideOffset: CURSOR_OFFSET }
    if (menuSide) return RESULT_PLACEMENT[menuSide]
    // The menu may open after the result: go by its setting until then.
    const side = userSettings.popupPlacement?.side ?? SIDE.top
    // There is no menu to go below yet.
    return side === SIDE.right ? RIGHT_OF_CURSOR : RESULT_PLACEMENT[side]
  }

  return (
    <>
      {feedback != null && (
        <Popover open>
          <PopoverAnchor virtualRef={feedbackAnchor} />
          <PopoverContent
            role="status"
            {...feedbackPlacement}
            className="pointer-events-none flex items-center gap-1 bg-gray-800 dark:bg-gray-600 px-2 py-1.5 text-xs text-white shadow-md"
          >
            <Check size={14} />
            {feedback.message}
          </PopoverContent>
        </Popover>
      )}
      <ResultPopup
        visible={result != null}
        positionRef={resultAnchor}
        {...getResultPlacement()}
      >
        {result?.content}
      </ResultPopup>
    </>
  )
}
