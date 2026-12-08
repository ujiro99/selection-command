import React, { useMemo, useRef } from "react"
import clsx from "clsx"
import { usePopupContext } from "@/hooks/usePopupContext"
import { Tooltip } from "../Tooltip"
import { RefreshCw, Check, AlertCircle } from "lucide-react"
import { ResultPopup } from "@/components/result/ResultPopup"
import { HoverCardPanel } from "@/components/hoverCard/HoverCardPanel"
import { WordLookupHint } from "@/components/hoverCard/WordLookupHint"
import { HoverWindowBridge } from "@/components/hoverCard/HoverWindowBridge"
import { useHoverCard } from "@/hooks/useHoverCard"
import { useSelectContext } from "@/hooks/useSelectContext"
import { useCommandExecutor } from "@/hooks/useCommandExecutor"
import { getCommandEnabled } from "@/lib/commandEnabled"
import { isEmpty } from "@/lib/utils"
import { PopupOption } from "@/services/option/defaultSettings"
import { ExecState, SIDE } from "@/const"
import { MenuImage } from "@/components/menu/MenuImage"
import type { ResolvedCommand } from "@/hooks/useSettingsWithImageCache"

import css from "./Menu.module.css"
import zc from "@/components/zoomCompensation.module.css"

type MenuItemProps = {
  menuRef: React.RefObject<Element>
  onlyIcon: boolean
  command: ResolvedCommand
}

export function MenuItem(props: MenuItemProps): React.ReactNode {
  const buttonRef = useRef(null)
  const { itemState, result, executeCommand, clearResult } =
    useCommandExecutor()
  const onlyIcon = props.onlyIcon
  const { iconUrl, title, preserveOriginalColor } = props.command
  const { isPreview, inOnboarding, clearHover } = usePopupContext()
  const { selectionText, target } = useSelectContext()
  // Searching URLs in a large selection is costly, so the result is kept
  // while the command and the selection are unchanged.
  const { enabled, detail } = useMemo(
    () => getCommandEnabled(props.command, location.href, selectionText),
    [props.command, selectionText],
  )
  // A vertical item shows its title, so the tooltip shows only the detail,
  // and is hidden when there is no detail.
  const message = onlyIcon
    ? itemState.message || [title, detail].filter(Boolean).join("\n")
    : (detail ?? "")
  const hoverCard = useHoverCard({
    command: props.command,
    selectionText,
    anchorRef: buttonRef,
  })

  function handleClick(e: React.MouseEvent) {
    if (isPreview) {
      return
    }
    if (hoverCard.enabled) {
      hoverCard.onClick()
      e.stopPropagation()
      return
    }
    if (props.menuRef.current == null) {
      return
    }

    const rect = props.menuRef.current.getBoundingClientRect()
    let position = { x: rect.right + 10, y: rect.top }

    // During onboarding, align to the right edge so the on-screen explanation stays visible.
    if (inOnboarding) {
      const innerWidth = window.innerWidth
      const x1 = innerWidth / 2 + 620 / 2 //  width of the explanation box
      const screenWidth = window.screen.width
      const x2 = screenWidth - PopupOption.width - 20
      position = { x: Math.min(x1, x2), y: rect.top }
    }

    const useSecondary = e.metaKey || e.ctrlKey

    executeCommand({
      command: props.command,
      position,
      selectionText,
      target,
      useSecondary,
    })

    e.stopPropagation()
  }

  return (
    <>
      <button
        type="button"
        className={clsx(
          css.item,
          css.button,
          {
            [css.itemHorizontal]: onlyIcon,
          },
          // Blocked while the popup or a folder around it animates, and
          // until the pointer moves over it (see useHoverGate).
          "hover:not-in-data-[hover-blocked]:bg-accent",
          zc.roundedSm,
        )}
        role="menuitem"
        aria-label={title}
        data-command-id={props.command.id}
        ref={buttonRef}
        onClick={handleClick}
        disabled={!enabled}
        {...(isPreview ? {} : hoverCard.triggerProps)}
      >
        <ImageWithState
          state={itemState.state}
          iconUrl={iconUrl}
          excludeFromGlobalIconColor={props.command.excludeFromGlobalIconColor}
          preserveOriginalColor={preserveOriginalColor}
        />
        {!onlyIcon && <span className={css.itemTitle}>{title}</span>}
        {hoverCard.windowOpen && hoverCard.command && (
          <HoverWindowBridge anchorRef={buttonRef} command={hoverCard.command} />
        )}
      </button>
      <Tooltip
        text={message}
        positionElm={buttonRef.current}
        // A hover card command shows its card on hover instead.
        disabled={isEmpty(message) || hoverCard.enabled}
        // Show beside a vertical item so as not to cover the adjacent items.
        side={onlyIcon ? undefined : SIDE.right}
      />
      <ResultPopup
        visible={result != null}
        positionRef={buttonRef}
        onClose={clearResult}
      >
        {result}
      </ResultPopup>
      {hoverCard.enabled && (
        <HoverCardPanel
          open={hoverCard.open}
          state={hoverCard.state}
          anchorRef={buttonRef}
          cardProps={hoverCard.cardProps}
          hint={
            hoverCard.wordLookupHint && (
              <WordLookupHint commandId={props.command.id} />
            )
          }
          onActivate={hoverCard.activate}
          onKeep={(card) => {
            hoverCard.keep(card)
            // The card under the pointer closes without a mouseleave.
            clearHover?.()
          }}
        />
      )}
    </>
  )
}

type ImageProps = {
  state: ExecState
  iconUrl: string
  excludeFromGlobalIconColor?: boolean
  preserveOriginalColor?: boolean
}

function ImageWithState(props: ImageProps): JSX.Element {
  const {
    iconUrl,
    state: status,
    excludeFromGlobalIconColor,
    preserveOriginalColor,
  } = props
  return (
    <>
      {status === ExecState.NONE && (
        <MenuImage
          className={css.itemImg}
          src={iconUrl}
          alt=""
          excludeFromGlobalIconColor={excludeFromGlobalIconColor}
          preserveOriginalColor={preserveOriginalColor}
        />
      )}
      {status === ExecState.EXECUTING && (
        <RefreshCw className={`${css.itemImg} ${css.apiIconLoading} rotate`} />
      )}
      {status === ExecState.SUCCESS && (
        <Check className={`${css.itemImg} ${css.apiIconSuccess}`} />
      )}
      {status === ExecState.FAIL && (
        <AlertCircle className={`${css.itemImg} ${css.apiIconError}`} />
      )}
    </>
  )
}
