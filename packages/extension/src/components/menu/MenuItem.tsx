import React, { useEffect, useMemo, useRef } from "react"
import clsx from "clsx"
import { usePopupContext } from "@/hooks/usePopupContext"
import { Tooltip } from "../Tooltip"
import { RefreshCw, Check, AlertCircle } from "lucide-react"
import { ResultPopup } from "@/components/result/ResultPopup"
import { useHoverCard } from "@/hooks/useHoverCard"
import { useCurrencyLabel } from "@/hooks/useCurrencyLabel"
import { useTextStyleLabel } from "@/hooks/useTextStyleLabel"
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
  const buttonRef = useRef<HTMLButtonElement>(null)
  const { itemState, result, executeCommand, clearResult } =
    useCommandExecutor()
  const onlyIcon = props.onlyIcon
  const { iconUrl, title, preserveOriginalColor } = props.command
  const { isPreview, inOnboarding, captureId, onCommandExecuted } =
    usePopupContext()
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
  // A currency command shows the converted amount at once, in place of its
  // title; the hover card tells the details.
  const currencyLabel = useCurrencyLabel(
    props.command,
    selectionText,
    enabled && !isPreview,
  )
  // A "Get Text Styles" command shows the font in the same way.
  const textStyleLabel = useTextStyleLabel(
    props.command,
    target,
    enabled && !isPreview,
  )
  const valueLabel = currencyLabel ?? textStyleLabel
  const label = valueLabel ?? (onlyIcon ? null : title)
  const hoverCard = useHoverCard({
    command: props.command,
    selectionText,
    anchorRef: buttonRef,
  })

  // Running another command closes the result of this one, so that the
  // results do not pile up. The root node also has the items in folders.
  const hasResult = result != null
  useEffect(() => {
    const button = buttonRef.current
    if (!hasResult || button == null) return
    const root = button.getRootNode()
    const onClick = (e: Event) => {
      const item = (e.target as Element).closest('[role="menuitem"]')
      if (item != null && item !== button) clearResult()
    }
    root.addEventListener("click", onClick, true)
    return () => root.removeEventListener("click", onClick, true)
  }, [hasResult])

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
      captureId,
      trigger: "menu",
    })
    onCommandExecuted?.()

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
        aria-label={valueLabel ? `${title}: ${valueLabel}` : title}
        data-command-id={props.command.id}
        ref={buttonRef}
        onClick={handleClick}
        disabled={!enabled}
        {...(isPreview || !enabled ? {} : hoverCard.triggerProps)}
      >
        <ImageWithState
          state={itemState.state}
          iconUrl={iconUrl}
          excludeFromGlobalIconColor={props.command.excludeFromGlobalIconColor}
          preserveOriginalColor={preserveOriginalColor}
        />
        {label != null && (
          <span
            className={clsx(
              css.itemTitle,
              valueLabel != null && "whitespace-nowrap tabular-nums",
            )}
          >
            {label}
          </span>
        )}
      </button>
      <Tooltip
        text={message}
        positionElm={buttonRef.current}
        // A hover card command shows its window on hover instead, unless it
        // is disabled, e.g. a currency command without an amount.
        disabled={isEmpty(message) || (hoverCard.enabled && enabled)}
        // Show beside a vertical item so as not to cover the adjacent items.
        side={onlyIcon ? undefined : SIDE.right}
      />
      <ResultPopup
        visible={hasResult}
        positionRef={buttonRef}
        // Beside a vertical item, as the tooltip.
        side={onlyIcon ? undefined : SIDE.right}
      >
        {result}
      </ResultPopup>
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
