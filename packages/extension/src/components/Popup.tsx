import {
  useState,
  useEffect,
  useMemo,
  forwardRef,
  type CSSProperties,
} from "react"
import { Popover, PopoverContent, PopoverAnchor } from "@/components/ui/popover"
import { Menu } from "@/components/menu/Menu"
import { useUserSettings } from "@/hooks/useSettings"
import { useDetectStartup } from "@/hooks/useDetectStartup"
import { useTabCommandReceiver } from "@/hooks/useTabCommandReceiver"
import { useSidePanelNavigation } from "@/hooks/useSidePanelNavigation"
import { useSidePanelAutoClose } from "@/hooks/useSidePanelAutoClose"
import { useSelectContext } from "@/hooks/useSelectContext"
import { popupContext } from "@/hooks/usePopupContext"
import { useThemeContext } from "@/hooks/useTheme"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import { useHoverGate } from "@/hooks/useHoverGate"
import { useHoldOpen } from "@/hooks/useHoldOpen"
import { isMac, isPointerOnPopup, onHover, cn } from "@/lib/utils"
import { getSelectionText } from "@/services/dom"
import { usesIconColor, toCssVariables } from "@/services/option/userStyles"
import { t } from "@/services/i18n"
import { Ipc, TabCommand } from "@/services/ipc"
import {
  getEffectivePopupSpeedValues,
  toPopupSpeedValues,
} from "@/services/option/popupSpeed"
import { EXIT_DURATION, SIDE, ALIGN } from "@/const"
import { VISUAL_SEARCH_LOCAL_START_EVENT } from "@/action/visualSearch"
import type { ResolvedCommand } from "@/hooks/useSettingsWithImageCache"

import css from "./Popup.module.css"
import zc from "./zoomCompensation.module.css"

export type PopupProps = {
  positionElm: Element | null
  isPreview?: boolean
  inOnboarding?: boolean
  /**
   * Commands shown in the menu on top of the user's own, without being
   * saved, e.g. the onboarding's AiPrompt command during its step. They do
   * not go through the icon color resolution, so each one states whether its
   * icon keeps its own colors.
   */
  extraCommands?: ResolvedCommand[]
}

export const Popup = forwardRef<HTMLDivElement, PopupProps>(
  (props: PopupProps, ref) => {
    useTabCommandReceiver()
    useSidePanelNavigation()
    useSidePanelAutoClose()

    const { userSettings } = useUserSettings()
    const { setDetectSelectionEnabled, setSelectionText } = useSelectContext()

    const [inTransition, setInTransition] = useState(false)
    const [shouldRender, setShouldRender] = useState(false)
    const [isHover, setIsHover] = useState(false)
    const { held, holdOpen } = useHoldOpen()
    const hoverOrHeld = isHover || held
    const { visible, isContextMenu } = useDetectStartup({
      ...props,
      isHover: hoverOrHeld,
    })

    const isPreview = props.isPreview === true
    const placement = userSettings?.popupPlacement
    const side = isPreview ? SIDE.bottom : (placement?.side ?? SIDE.top)
    const align = isPreview ? ALIGN.center : (placement?.align ?? ALIGN.start)
    const sideOffset = isPreview ? 0 : (placement?.sideOffset ?? 0)
    const alignOffset = isPreview ? 0 : (placement?.alignOffset ?? 0)

    const hoverGate = useHoverGate()
    const zoomCompensation = useZoomCompensation()
    const userStyles = {
      ...toCssVariables(userSettings?.userStyles),
      "--sc-zoom-compensation": zoomCompensation,
      // mt-2, scaled like the other fixed lengths
      ...(isPreview && { marginTop: 8 * zoomCompensation }),
    } as CSSProperties

    useEffect(() => {
      let transitionTimer: NodeJS.Timeout
      let delayTimer: NodeJS.Timeout
      if (!visible) {
        // Exit transition
        setInTransition(true)
        transitionTimer = setTimeout(() => {
          setInTransition(false)
        }, EXIT_DURATION)
        delayTimer = setTimeout(() => {
          setShouldRender(false)
        }, EXIT_DURATION)
      } else {
        // Enter transition
        // The delay has no effect when the menu is opened explicitly.
        const { popupDelay: delay, popupDuration: duration } =
          getEffectivePopupSpeedValues(
            toPopupSpeedValues(userSettings?.userStyles),
            userSettings?.startupMethod?.method,
          )
        setInTransition(true)
        transitionTimer = setTimeout(() => {
          setInTransition(false)
        }, duration + delay)
        delayTimer = setTimeout(() => {
          setShouldRender(true)
        }, delay)
      }
      return () => {
        clearTimeout(transitionTimer)
        clearTimeout(delayTimer)
      }
    }, [visible, userSettings?.userStyles, userSettings?.startupMethod?.method])

    // Unmount immediately (skipping EXIT_DURATION fade) when Visual Search
    // starts so the popup never appears inside the frozen screenshot snapshot.
    useEffect(() => {
      if (isPreview) return
      const onVisualSearchStart = () => {
        setInTransition(false)
        setShouldRender(false)
      }
      window.addEventListener(
        VISUAL_SEARCH_LOCAL_START_EVENT,
        onVisualSearchStart,
      )
      return () =>
        window.removeEventListener(
          VISUAL_SEARCH_LOCAL_START_EVENT,
          onVisualSearchStart,
        )
    }, [isPreview])

    useEffect(() => {
      if (!visible || props.positionElm == null) {
        setDetectSelectionEnabled(true)
      }
    }, [visible, props.positionElm, setDetectSelectionEnabled])

    // While hovered or held, the selection must stay as it is.
    useEffect(() => {
      setDetectSelectionEnabled(!hoverOrHeld)
    }, [hoverOrHeld, setDetectSelectionEnabled])

    const handleOnHover = (hover: boolean) => setIsHover(hover)

    // The hover window closes once the window of the page takes the focus,
    // e.g. on a click on the page or on the menu. On macOS, the page gets
    // no event of the click that took the focus, but its hover state tells
    // where the pointer is. Off the menu, dismiss the menu too.
    // Selection tracking is paused while the hover window holds the menu
    // open. Clear the cached selection to dismiss it.
    // With "Keep Menu Open on Focus Change", the menu stays to run another
    // command. The selection is read again, as a click on the page may have
    // cleared it while the tracking was paused.
    const keepMenuOpen =
      userSettings?.startupMethod?.keepMenuOpenOnFocusChange === true
    useEffect(() => {
      if (isPreview) return
      return Ipc.addListener(TabCommand.hoverWindowDismissed, () => {
        if (!isPointerOnPopup()) {
          setIsHover(false)
          setSelectionText(keepMenuOpen ? getSelectionText() : "")
        }
        return false
      })
    }, [isPreview, keepMenuOpen, setSelectionText])

    // The dark theme paints recolorable icons (not favicons or brand icons)
    // in its own icon color, as the global icon color setting would: they
    // are mostly black glyphs that would vanish on the dark background.
    const hasIconColor = usesIconColor(
      userSettings?.userStyles,
      useThemeContext() === "dark",
    )
    // Stable while these are, so that the folders' contexts built on it
    // are too.
    const inOnboarding = props.inOnboarding
    const extraCommands = props.extraCommands
    const context = useMemo(
      () => ({
        isPreview,
        inTransition,
        inOnboarding,
        extraCommands,
        side,
        align,
        hasIconColor,
        holdOpen,
      }),
      [
        isPreview,
        inTransition,
        inOnboarding,
        extraCommands,
        side,
        align,
        hasIconColor,
        holdOpen,
      ],
    )

    return (
      <popupContext.Provider value={context}>
        {isPreview && <PreviewDesc {...props} />}
        <Popover open={visible}>
          <PopoverAnchor virtualRef={{ current: props.positionElm }} />
          {shouldRender && props.positionElm && (
            <PopoverContent
              ref={ref}
              side={side}
              align={align}
              sideOffset={sideOffset * zoomCompensation}
              alignOffset={alignOffset * zoomCompensation}
              className={cn(
                css.popup,
                zc.rounded,
                zc.shadowXl,
                isPreview && "z-10",
              )}
              style={userStyles}
              {...onHover(handleOnHover, true)}
              {...hoverGate}
            >
              {!isContextMenu ? <Menu /> : null}
            </PopoverContent>
          )}
        </Popover>
      </popupContext.Provider>
    )
  },
)

export function PreviewDesc(props: PopupProps) {
  const { visible, isContextMenu, isKeyboard, isLeftClickHold } =
    useDetectStartup(props)
  const { userSettings } = useUserSettings()
  const key = userSettings?.startupMethod?.keyboardParam

  const os = isMac() ? "mac" : "windows"
  const keyLabel = t(`Option_keyboardParam_${key}_${os}`)

  return (
    <>
      <p className={css.previewLabel}>
        <span>Preview...</span>
      </p>
      {isContextMenu && (
        <p className={css.previewDescription}>{t("previewOnContextMenu")}</p>
      )}
      {!visible && isKeyboard && (
        <p className={css.previewDescription}>
          {t("previewOnKeyboard", [keyLabel])}
        </p>
      )}
      {!visible && isLeftClickHold && (
        <p className={css.previewDescription}>
          {t("previewOnLeftClickHold", [keyLabel])}
        </p>
      )}
    </>
  )
}
